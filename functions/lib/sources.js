import { importPublication as importOpenGraph } from "./import.js";
import { publicHttpsUrl } from "./guards.js";
import { slugFromTitle } from "./content.js";

/**
 * Multi-source publication import.
 *
 * Readiness:
 * - vc.ru / open-graph: real Open Graph import
 * - telegram: URL parse always; Bot API enrichment when TELEGRAM_BOT_TOKEN is set
 * - vk: URL parse always; wall.getById when VK_ACCESS_TOKEN is set
 */

function hostOf(url) {
  return url.hostname.replace(/^www\./, "");
}

export function detectSource(url) {
  const host = hostOf(url);
  if (host === "vc.ru" || host === "vcru.ru") return "vc.ru";
  if (host === "t.me" || host === "telegram.me") return "telegram";
  if (host === "vk.com" || host === "m.vk.com") return "vk";
  return "open-graph";
}

export function parseTelegramUrl(url) {
  const path = url.pathname.replace(/\/+$/, "");
  const parts = path.split("/").filter(Boolean);
  if (!parts.length) return { error: "Не удалось разобрать ссылку Telegram." };

  // t.me/c/<internal_id>/<message_id> — private/supergroup style
  if (parts[0] === "c" && parts.length >= 3) {
    const internalId = parts[1];
    const messageId = Number(parts[2]);
    if (!/^\d+$/.test(internalId) || !Number.isInteger(messageId) || messageId < 1) {
      return { error: "Некорректный идентификатор поста Telegram." };
    }
    return {
      kind: "private_channel",
      channelId: `-100${internalId}`,
      channelUsername: "",
      messageId,
      externalId: `tg:c:${internalId}:${messageId}`
    };
  }

  // t.me/s/username/123 — public web preview path
  let username = parts[0] === "s" ? parts[1] : parts[0];
  let messagePart = parts[0] === "s" ? parts[2] : parts[1];
  if (!username || username.startsWith("+")) {
    return { error: "Приватные invite-ссылки Telegram не поддерживаются." };
  }
  username = username.replace(/^@/, "");
  if (!/^[A-Za-z0-9_]{4,64}$/.test(username)) {
    return { error: "Некорректное имя канала Telegram." };
  }
  const messageId = messagePart ? Number(messagePart) : null;
  if (messagePart && (!Number.isInteger(messageId) || messageId < 1)) {
    return { error: "Некорректный номер поста Telegram." };
  }
  return {
    kind: "public_channel",
    channelId: "",
    channelUsername: username,
    messageId,
    externalId: messageId ? `tg:@${username}:${messageId}` : `tg:@${username}`
  };
}

export function parseVkUrl(url) {
  const wall = url.pathname.match(/wall(-?\d+)_(\d+)/i)
    || String(url.searchParams.get("w") || "").match(/wall(-?\d+)_(\d+)/i);
  if (wall) {
    const ownerId = Number(wall[1]);
    const postId = Number(wall[2]);
    if (!Number.isInteger(ownerId) || !Number.isInteger(postId) || postId < 1) {
      return { error: "Некорректный идентификатор записи VK." };
    }
    return {
      ownerId,
      postId,
      externalId: `vk:${ownerId}_${postId}`,
      apiId: `${ownerId}_${postId}`
    };
  }
  return { error: "Нужна ссылка вида https://vk.com/wall-123_456." };
}

async function telegramBotGetChat(token, chatId) {
  const endpoint = `https://api.telegram.org/bot${token}/getChat`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId })
  });
  if (!response.ok) return null;
  const payload = await response.json().catch(() => null);
  if (!payload?.ok || !payload.result) return null;
  return payload.result;
}

async function importTelegram(url, env = {}) {
  const parsed = parseTelegramUrl(url);
  if (parsed.error) return { error: parsed.error };

  const sourceUrl = url.toString();
  const base = {
    source: "telegram",
    sourceUrl,
    sourceName: parsed.channelUsername ? `t.me/${parsed.channelUsername}` : "telegram",
    externalId: parsed.externalId,
    channelUsername: parsed.channelUsername || "",
    channelId: parsed.channelId || "",
    messageId: parsed.messageId || null,
    title: "",
    summary: "",
    coverUrl: "",
    date: "",
    author: parsed.channelUsername ? `@${parsed.channelUsername}` : "",
    suggestedSlug: ""
  };

  const token = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) {
    return {
      ...base,
      manual: true,
      needs_manual: true,
      readiness: "partial",
      unavailable: "Разобраны channel/post id. Текст поста через Bot API недоступен без TELEGRAM_BOT_TOKEN и доступа бота к каналу. Заполните заголовок и описание вручную."
    };
  }

  const chatRef = parsed.channelUsername ? `@${parsed.channelUsername}` : parsed.channelId;
  if (!chatRef) {
    return {
      ...base,
      manual: true,
      needs_manual: true,
      readiness: "partial",
      unavailable: "Не удалось определить chat_id для Bot API."
    };
  }

  try {
    const chat = await telegramBotGetChat(token, chatRef);
    if (!chat) {
      return {
        ...base,
        manual: true,
        needs_manual: true,
        readiness: "partial",
        unavailable: "Bot API getChat не вернул данные. Проверьте токен и что бот добавлен в канал."
      };
    }
    const title = String(chat.title || parsed.channelUsername || "Telegram").trim();
    const summary = String(chat.description || "").trim().slice(0, 1000);
    return {
      ...base,
      manual: !parsed.messageId,
      needs_manual: true,
      readiness: "partial",
      title,
      summary,
      author: title,
      suggestedSlug: slugFromTitle(`${title} ${parsed.messageId || ""}`.trim()),
      unavailable: parsed.messageId
        ? "Канал подтверждён через Bot API. Текст конкретного поста Bot API не отдаёт без прав администратора/пересылки — проверьте и дополните поля вручную."
        : "Получены данные канала. Укажите ссылку на конкретный пост для привязки message id."
    };
  } catch {
    return {
      ...base,
      manual: true,
      needs_manual: true,
      readiness: "partial",
      unavailable: "Ошибка запроса к Telegram Bot API. Заполните поля вручную."
    };
  }
}

async function importVk(url, env = {}) {
  const parsed = parseVkUrl(url);
  if (parsed.error) return { error: parsed.error };

  const sourceUrl = url.toString();
  const base = {
    source: "vk",
    sourceUrl,
    sourceName: "vk.com",
    externalId: parsed.externalId,
    ownerId: parsed.ownerId,
    postId: parsed.postId,
    title: "",
    summary: "",
    coverUrl: "",
    date: "",
    author: "",
    suggestedSlug: ""
  };

  const token = String(env.VK_ACCESS_TOKEN || "").trim();
  if (!token) {
    return {
      ...base,
      manual: true,
      needs_manual: true,
      readiness: "partial",
      unavailable: "Разобраны owner_id и post_id. Для текста и обложки нужен VK_ACCESS_TOKEN (официальный API wall.getById). Заполните поля вручную или задайте секрет."
    };
  }

  try {
    const api = new URL("https://api.vk.com/method/wall.getById");
    api.searchParams.set("posts", parsed.apiId);
    api.searchParams.set("access_token", token);
    api.searchParams.set("v", "5.199");
    const response = await fetch(api.toString(), { method: "GET" });
    if (!response.ok) {
      return {
        ...base,
        manual: true,
        needs_manual: true,
        readiness: "partial",
        unavailable: "VK API вернул ошибку сети. Заполните поля вручную."
      };
    }
    const payload = await response.json().catch(() => null);
    if (payload?.error) {
      return {
        ...base,
        manual: true,
        needs_manual: true,
        readiness: "partial",
        unavailable: `VK API: ${payload.error.error_msg || "ошибка доступа"}. Заполните поля вручную.`
      };
    }
    const item = payload?.response?.[0] || payload?.response?.items?.[0];
    if (!item) {
      return {
        ...base,
        manual: true,
        needs_manual: true,
        readiness: "partial",
        unavailable: "Запись VK не найдена или закрыта. Заполните поля вручную."
      };
    }
    const text = String(item.text || "").trim();
    const title = text.split("\n").map((line) => line.trim()).find(Boolean)?.slice(0, 300) || `VK ${parsed.apiId}`;
    const summary = text.slice(0, 1000);
    let coverUrl = "";
    const photo = (item.attachments || []).find((entry) => entry.type === "photo")?.photo;
    if (photo?.sizes?.length) {
      const best = [...photo.sizes].sort((a, b) => (b.width || 0) - (a.width || 0))[0];
      coverUrl = publicHttpsUrl(best?.url)?.toString() || "";
    }
    const date = item.date ? new Date(item.date * 1000).toISOString().slice(0, 10) : "";
    return {
      ...base,
      manual: false,
      needs_manual: false,
      readiness: "live",
      title,
      summary: summary || title,
      coverUrl,
      date,
      author: String(parsed.ownerId),
      suggestedSlug: slugFromTitle(title)
    };
  } catch {
    return {
      ...base,
      manual: true,
      needs_manual: true,
      readiness: "partial",
      unavailable: "Ошибка запроса к VK API. Заполните поля вручную."
    };
  }
}

export async function importFromUrl(target, env = {}) {
  const url = publicHttpsUrl(target);
  if (!url) return { error: "Нужна публичная HTTPS-ссылка." };
  const source = detectSource(url);
  if (source === "telegram") return importTelegram(url, env);
  if (source === "vk") return importVk(url, env);
  const result = await importOpenGraph(url.toString());
  if (result.error) return result;
  return {
    ...result,
    source: result.adapter || source,
    readiness: "live",
    suggestedSlug: result.suggestedSlug || slugFromTitle(result.title || "")
  };
}

export function listSources(env = {}) {
  const hasTelegram = Boolean(String(env.TELEGRAM_BOT_TOKEN || "").trim());
  const hasVk = Boolean(String(env.VK_ACCESS_TOKEN || "").trim());
  return [
    {
      id: "vc.ru",
      label: "VC.ru",
      readiness: "live",
      readinessLabel: "Реальный импорт",
      mode: "open-graph",
      status: "live"
    },
    {
      id: "open-graph",
      label: "Другой HTTPS URL",
      readiness: "live",
      readinessLabel: "Реальный импорт",
      mode: "open-graph",
      status: "live"
    },
    {
      id: "telegram",
      label: "Telegram",
      readiness: "partial",
      readinessLabel: hasTelegram
        ? "Частичный импорт (Bot API: канал; текст поста — вручную)"
        : "Частичный импорт (разбор URL) + ручной ввод",
      mode: hasTelegram ? "bot-api+manual" : "url-parse+manual",
      status: hasTelegram ? "partial" : "manual",
      tokenConfigured: hasTelegram,
      secret: "TELEGRAM_BOT_TOKEN"
    },
    {
      id: "vk",
      label: "VK",
      readiness: hasVk ? "live" : "partial",
      readinessLabel: hasVk
        ? "Реальный импорт (wall.getById)"
        : "Частичный импорт (разбор URL) + ручной ввод",
      mode: hasVk ? "wall.getById" : "url-parse+manual",
      status: hasVk ? "live" : "manual",
      tokenConfigured: hasVk,
      secret: "VK_ACCESS_TOKEN"
    }
  ];
}
