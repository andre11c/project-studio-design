import { clientIp } from "./access.js";
import { sha256Hex } from "./crypto.js";
import { ensureEngagement } from "./engagement-schema.js";

const COMMENT_WINDOW_MS = 10 * 60 * 1000;
const COMMENT_MAX_PER_WINDOW = 3;
const COMMENT_MAX_URLS = 2;

function cleanText(value, max) {
  return String(value ?? "").replace(/\u0000/g, "").trim().slice(0, max);
}

function ratePepper(env) {
  return String(env?.COMMENT_RATE_PEPPER || env?.ADMIN_PASSWORD_SALT || "psd-comments-dev").slice(0, 128);
}

export function validateCommentInput(body) {
  // Honeypot: bots fill hidden "website"; humans leave it empty. Not sufficient alone.
  if (cleanText(body?.website, 100)) return { error: "Запрос отклонён." };
  const publicationId = cleanText(body?.publicationId || body?.publication_id, 80);
  const authorName = cleanText(body?.authorName || body?.author_name, 80);
  const text = cleanText(body?.body, 2000);
  const parentId = cleanText(body?.parentId || body?.parent_id, 80);
  if (!/^[0-9a-f-]{36}$/i.test(publicationId)) return { error: "Некорректная публикация." };
  if (authorName.length < 2) return { error: "Укажите имя (не меньше 2 символов)." };
  if (/[<>]/.test(authorName) || /https?:\/\//i.test(authorName)) return { error: "Имя содержит недопустимые символы." };
  if (text.length < 3) return { error: "Комментарий слишком короткий." };
  if (text.length > 2000) return { error: "Комментарий слишком длинный." };
  const urls = text.match(/https?:\/\/|www\./gi) || [];
  if (urls.length > COMMENT_MAX_URLS) return { error: "Слишком много ссылок." };
  if (/https?:\/\//i.test(text) && text.length < 40) return { error: "Подозрительный комментарий отклонён." };
  if (/(.)\1{12,}/.test(text)) return { error: "Подозрительный комментарий отклонён." };
  if (parentId && !/^[0-9a-f-]{36}$/i.test(parentId)) return { error: "Некорректный родительский комментарий." };
  return {
    publicationId,
    authorName,
    body: text,
    parentId: parentId || null
  };
}

export async function listComments(env, { publicationId, status = "approved", limit = 50 } = {}) {
  if (!env?.DB) return { error: "База D1 ещё не подключена.", status: 503 };
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  try {
    await ensureEngagement(env);
    if (publicationId && status === "approved") {
      const rows = (await env.DB.prepare(
        "SELECT id, publication_id, author_name, body, status, created_at, parent_id FROM comments WHERE publication_id = ? AND status = 'approved' ORDER BY created_at ASC LIMIT ?"
      ).bind(publicationId, safeLimit).all()).results || [];
      return { ok: true, comments: rows };
    }
    if (status === "pending") {
      const rows = (await env.DB.prepare(
        "SELECT id, publication_id, author_name, body, status, created_at, parent_id FROM comments WHERE status = 'pending' ORDER BY created_at ASC LIMIT ?"
      ).bind(safeLimit).all()).results || [];
      return { ok: true, comments: rows };
    }
    const rows = (await env.DB.prepare(
      "SELECT id, publication_id, author_name, body, status, created_at, parent_id FROM comments ORDER BY created_at DESC LIMIT ?"
    ).bind(safeLimit).all()).results || [];
    return { ok: true, comments: rows };
  } catch {
    return { error: "Таблицы комментариев ещё не созданы.", status: 503 };
  }
}

async function consumeCommentBudget(env, visitorHash, windowStart) {
  await env.DB.prepare(
    "INSERT OR IGNORE INTO comment_rate (visitor_hash, window_start, count) VALUES (?, ?, 0)"
  ).bind(visitorHash, windowStart).run();
  const updated = await env.DB.prepare(
    "UPDATE comment_rate SET count = count + 1 WHERE visitor_hash = ? AND window_start = ? AND count < ?"
  ).bind(visitorHash, windowStart, COMMENT_MAX_PER_WINDOW).run();
  return Number(updated?.meta?.changes || 0) > 0;
}

export async function createComment(request, env, rawBody) {
  if (!env?.DB) return { ok: false, status: 503, error: "База D1 ещё не подключена." };
  const parsed = validateCommentInput(rawBody || {});
  if (parsed.error) return { ok: false, status: 400, error: parsed.error };

  const ip = clientIp(request);
  if (!ip || ip === "unknown") {
    return { ok: false, status: 503, error: "Не удалось проверить источник запроса." };
  }

  const visitorHash = await sha256Hex(`comment|${ip}|${ratePepper(env)}`);
  const now = Date.now();
  const windowStart = new Date(Math.floor(now / COMMENT_WINDOW_MS) * COMMENT_WINDOW_MS).toISOString();

  try {
    await ensureEngagement(env);
    const publication = await env.DB.prepare(
      "SELECT id, status FROM records WHERE id = ? AND kind = 'publication'"
    ).bind(parsed.publicationId).first();
    if (!publication) return { ok: false, status: 404, error: "Публикация не найдена." };
    if (publication.status !== "published") {
      return { ok: false, status: 403, error: "Комментарии доступны только у опубликованных материалов." };
    }

    if (parsed.parentId) {
      const parent = await env.DB.prepare(
        "SELECT id, publication_id, status FROM comments WHERE id = ?"
      ).bind(parsed.parentId).first();
      if (!parent || parent.publication_id !== parsed.publicationId) {
        return { ok: false, status: 400, error: "Родительский комментарий не найден." };
      }
      if (parent.status !== "approved") {
        return { ok: false, status: 400, error: "Ответ возможен только к одобренному комментарию." };
      }
    }

    const allowed = await consumeCommentBudget(env, visitorHash, windowStart);
    if (!allowed) {
      return { ok: false, status: 429, error: "Слишком много комментариев. Подождите немного." };
    }

    const id = crypto.randomUUID();
    const createdAt = new Date(now).toISOString();
    // ip_hash retained only for short-window abuse review; peppered, not raw IP.
    await env.DB.prepare(
      "INSERT INTO comments (id, publication_id, author_name, body, status, created_at, ip_hash, parent_id) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)"
    ).bind(id, parsed.publicationId, parsed.authorName, parsed.body, createdAt, visitorHash, parsed.parentId).run();

    return {
      ok: true,
      status: 201,
      comment: {
        id,
        publication_id: parsed.publicationId,
        status: "pending",
        created_at: createdAt
      },
      message: "Комментарий отправлен на модерацию."
    };
  } catch {
    return { ok: false, status: 503, error: "Не удалось сохранить комментарий. Проверьте таблицы engagement." };
  }
}

export async function moderateComment(env, id, status) {
  if (!env?.DB) return { ok: false, status: 503, error: "База D1 ещё не подключена." };
  const next = status === "approved" || status === "rejected" || status === "pending" ? status : "";
  if (!next) return { ok: false, status: 400, error: "Статус: pending, approved или rejected." };
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ""))) return { ok: false, status: 400, error: "Некорректный идентификатор." };
  try {
    await ensureEngagement(env);
    const result = await env.DB.prepare("UPDATE comments SET status = ? WHERE id = ?").bind(next, id).run();
    if (!(Number(result?.meta?.changes || 0) > 0)) {
      return { ok: false, status: 404, error: "Комментарий не найден." };
    }
    return { ok: true, id, status: next };
  } catch {
    return { ok: false, status: 503, error: "Не удалось обновить комментарий." };
  }
}

export async function deleteComment(env, id) {
  if (!env?.DB) return { ok: false, status: 503, error: "База D1 ещё не подключена." };
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ""))) return { ok: false, status: 400, error: "Некорректный идентификатор." };
  try {
    await ensureEngagement(env);
    const result = await env.DB.prepare("DELETE FROM comments WHERE id = ?").bind(id).run();
    if (!(Number(result?.meta?.changes || 0) > 0)) {
      return { ok: false, status: 404, error: "Комментарий не найден." };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 503, error: "Не удалось удалить комментарий." };
  }
}

export async function deleteCommentsForPublication(env, publicationId) {
  if (!env?.DB || !publicationId) return { ok: false };
  try {
    await env.DB.prepare("DELETE FROM comments WHERE publication_id = ?").bind(publicationId).run();
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
