import { clientIp } from "./access.js";
import { sha256Hex } from "./crypto.js";

const BOT_UA = /bot|spider|crawl|slurp|facebookexternalhit|preview|wget|curl|python-requests|httpclient|monitoring|uptime/i;

export function isBotUserAgent(value) {
  return BOT_UA.test(String(value || ""));
}

export function utcDay(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

export function normalizeViewPath(pathname) {
  let path = String(pathname || "/").split("?")[0].split("#")[0];
  if (!path.startsWith("/")) path = `/${path}`;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1) + "/";
  if (!/^\/[a-z0-9\-/_]*$/i.test(path) || path.length > 200) return "";
  if (path.startsWith("/api") || path.startsWith("/admin")) return "";
  return path;
}

export async function recordSiteView(request, env, pathInput) {
  if (!env?.DB) return { ok: false, status: 503, error: "База D1 ещё не подключена." };
  const path = normalizeViewPath(pathInput);
  if (!path) return { ok: false, status: 400, error: "Некорректный путь." };
  if (request.method.toUpperCase() !== "POST") return { ok: false, status: 405, error: "Нужен POST." };
  if (isBotUserAgent(request.headers.get("user-agent"))) return { ok: true, counted: false, reason: "bot" };

  const day = utcDay();
  const ip = clientIp(request);
  const ua = String(request.headers.get("user-agent") || "").slice(0, 120);
  const dedupKey = await sha256Hex(`${path}|${day}|${ip}|${ua}`);
  const now = new Date().toISOString();

  try {
    const existing = await env.DB.prepare("SELECT dedup_key FROM site_view_dedup WHERE dedup_key = ?")
      .bind(dedupKey)
      .first();
    if (existing) return { ok: true, counted: false, reason: "duplicate" };

    await env.DB.prepare(
      "INSERT INTO site_view_dedup (dedup_key, path, day, seen_at) VALUES (?, ?, ?, ?)"
    ).bind(dedupKey, path, day, now).run();

    await env.DB.prepare(
      `INSERT INTO site_views_daily (path, day, views) VALUES (?, ?, 1)
       ON CONFLICT(path, day) DO UPDATE SET views = site_views_daily.views + 1`
    ).bind(path, day).run();

    // Best-effort cleanup of old dedup rows (ignore failures).
    try {
      const cutoff = utcDay(Date.now() - 3 * 24 * 60 * 60 * 1000);
      await env.DB.prepare("DELETE FROM site_view_dedup WHERE day < ?").bind(cutoff).run();
    } catch {
      /* optional */
    }

    return { ok: true, counted: true };
  } catch {
    return { ok: false, status: 503, error: "Не удалось записать просмотр. Проверьте таблицы engagement." };
  }
}

export async function getSiteViewStats(env, { path = "", days = 30 } = {}) {
  if (!env?.DB) return { error: "База D1 ещё не подключена.", status: 503 };
  const windowDays = Math.min(Math.max(Number(days) || 30, 1), 90);
  const fromDay = utcDay(Date.now() - (windowDays - 1) * 24 * 60 * 60 * 1000);
  try {
    let rows;
    if (path) {
      const normalized = normalizeViewPath(path);
      rows = (await env.DB.prepare(
        "SELECT path, day, views FROM site_views_daily WHERE path = ? AND day >= ? ORDER BY day ASC"
      ).bind(normalized, fromDay).all()).results || [];
    } else {
      rows = (await env.DB.prepare(
        "SELECT path, day, views FROM site_views_daily WHERE day >= ? ORDER BY views DESC, path ASC"
      ).bind(fromDay).all()).results || [];
    }

    const byPath = new Map();
    let total = 0;
    for (const row of rows) {
      total += Number(row.views) || 0;
      const current = byPath.get(row.path) || { path: row.path, views: 0, days: [] };
      current.views += Number(row.views) || 0;
      current.days.push({ day: row.day, views: Number(row.views) || 0 });
      byPath.set(row.path, current);
    }

    const popular = [...byPath.values()].sort((a, b) => b.views - a.views).slice(0, 20);
    return {
      ok: true,
      metric: "site_views",
      note: "Только просмотры страниц Project Studio Design. Внешние просмотры VC.ru/Telegram/VK сюда не входят.",
      fromDay,
      total,
      popular,
      series: path ? (byPath.get(normalizeViewPath(path))?.days || []) : []
    };
  } catch {
    return { error: "Таблицы статистики ещё не созданы.", status: 503 };
  }
}
