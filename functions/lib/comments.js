import { clientIp } from "./access.js";
import { sha256Hex } from "./crypto.js";

const COMMENT_WINDOW_MS = 10 * 60 * 1000;
const COMMENT_MAX_PER_WINDOW = 3;

function cleanText(value, max) {
  return String(value ?? "").replace(/\u0000/g, "").trim().slice(0, max);
}

export function validateCommentInput(body) {
  // Honeypot: bots fill hidden "website"; humans leave it empty.
  if (cleanText(body?.website, 100)) return { error: "Запрос отклонён." };
  const publicationId = cleanText(body?.publicationId || body?.publication_id, 80);
  const authorName = cleanText(body?.authorName || body?.author_name, 80);
  const text = cleanText(body?.body, 2000);
  const parentId = cleanText(body?.parentId || body?.parent_id, 80);
  if (!/^[0-9a-z-]{8,80}$/i.test(publicationId)) return { error: "Некорректная публикация." };
  if (authorName.length < 2) return { error: "Укажите имя (не меньше 2 символов)." };
  if (/[<>]/.test(authorName)) return { error: "Имя содержит недопустимые символы." };
  if (text.length < 3) return { error: "Комментарий слишком короткий." };
  if (/https?:\/\//i.test(text) && text.length < 40) return { error: "Подозрительный комментарий отклонён." };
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

export async function createComment(request, env, rawBody) {
  if (!env?.DB) return { ok: false, status: 503, error: "База D1 ещё не подключена." };
  const parsed = validateCommentInput(rawBody || {});
  if (parsed.error) return { ok: false, status: 400, error: parsed.error };

  const ip = clientIp(request);
  const ipHash = await sha256Hex(`${ip}|comment`);
  const now = Date.now();
  const windowStart = new Date(now - COMMENT_WINDOW_MS).toISOString();

  try {
    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM comments WHERE ip_hash = ? AND created_at >= ?"
    ).bind(ipHash, windowStart).first();
    if (Number(recent?.n || 0) >= COMMENT_MAX_PER_WINDOW) {
      return { ok: false, status: 429, error: "Слишком много комментариев. Подождите немного." };
    }

    const id = crypto.randomUUID();
    const createdAt = new Date(now).toISOString();
    await env.DB.prepare(
      "INSERT INTO comments (id, publication_id, author_name, body, status, created_at, ip_hash, parent_id) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)"
    ).bind(id, parsed.publicationId, parsed.authorName, parsed.body, createdAt, ipHash, parsed.parentId).run();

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
    await env.DB.prepare("UPDATE comments SET status = ? WHERE id = ?").bind(next, id).run();
    return { ok: true, id, status: next };
  } catch {
    return { ok: false, status: 503, error: "Не удалось обновить комментарий." };
  }
}

export async function deleteComment(env, id) {
  if (!env?.DB) return { ok: false, status: 503, error: "База D1 ещё не подключена." };
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ""))) return { ok: false, status: 400, error: "Некорректный идентификатор." };
  try {
    await env.DB.prepare("DELETE FROM comments WHERE id = ?").bind(id).run();
    return { ok: true };
  } catch {
    return { ok: false, status: 503, error: "Не удалось удалить комментарий." };
  }
}
