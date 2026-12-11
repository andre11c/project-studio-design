import { clientIp } from "./access.js";
import { sha256Hex } from "./crypto.js";
import { ensureEngagement } from "./engagement-schema.js";

const BOT_UA = /bot|spider|crawl|slurp|facebookexternalhit|preview|wget|curl|python-requests|httpclient|monitoring|uptime|headless|phantom|selenium|scrapy/i;
const MAX_VIEWS_PER_VISITOR_DAY = 40;

export function isBotUserAgent(value) {
  return BOT_UA.test(String(value || ""));
}

export function utcDay(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

export function normalizeViewPath(pathname) {
  let path = String(pathname || "/").split("?")[0].split("#")[0];
  if (!path.startsWith("/")) path = `/${path}`;
  // Canonicalize to trailing-slash form used by the static site (except root).
  if (path.length > 1 && !path.endsWith("/")) path = `${path}/`;
  if (path.length > 1 && path.endsWith("//")) path = path.replace(/\/+$/, "/");
  if (!/^\/[a-z0-9\-/_]*$/i.test(path) || path.length > 200) return "";
  if (path.startsWith("/api") || path.startsWith("/admin")) return "";
  return path;
}

/** Only count paths that match the public site map (blocks invented slug flooding). */
export function isAllowedViewPath(path) {
  if (path === "/") return true;
  if (/^\/(about|products|media|contacts)\/$/i.test(path)) return true;
  if (/^\/directions(\/[a-z0-9-]+)?\/$/i.test(path)) return true;
  if (/^\/publications(\/[a-z0-9-]+)?\/$/i.test(path)) return true;
  if (/^\/studio-hash\/$/i.test(path)) return true;
  return false;
}

function viewPepper(env) {
  return String(env?.VIEW_DEDUP_PEPPER || env?.ADMIN_PASSWORD_SALT || "psd-views-dev").slice(0, 128);
}

export async function visitorDayHash(request, env, day) {
  const ip = clientIp(request);
  if (!ip || ip === "unknown") return "";
  // Daily salt rotates the stored identifier so multi-day linkage is harder.
  return sha256Hex(`view|${day}|${ip}|${viewPepper(env)}`);
}

export async function recordSiteView(request, env, pathInput) {
  if (!env?.DB) return { ok: false, status: 503, error: "База D1 ещё не подключена." };
  const path = normalizeViewPath(pathInput);
  if (!path || !isAllowedViewPath(path)) return { ok: false, status: 400, error: "Некорректный путь." };
  if (request.method.toUpperCase() !== "POST") return { ok: false, status: 405, error: "Нужен POST." };
  if (isBotUserAgent(request.headers.get("user-agent"))) return { ok: true, counted: false, reason: "bot" };

  const day = utcDay();
  const visitorHash = await visitorDayHash(request, env, day);
  if (!visitorHash) return { ok: true, counted: false, reason: "no_ip" };

  // Dedup without raw UA (client-controlled) and without storing raw IP.
  const dedupKey = await sha256Hex(`dedup|${path}|${day}|${visitorHash}`);
  const now = new Date().toISOString();

  try {
    await ensureEngagement(env);
    const budgetInsert = await env.DB.prepare(
      "INSERT OR IGNORE INTO site_view_budget (visitor_hash, day, counted) VALUES (?, ?, 0)"
    ).bind(visitorHash, day).run();

    const budget = await env.DB.prepare(
      "SELECT counted FROM site_view_budget WHERE visitor_hash = ? AND day = ?"
    ).bind(visitorHash, day).first();
    if (Number(budget?.counted || 0) >= MAX_VIEWS_PER_VISITOR_DAY) {
      return { ok: true, counted: false, reason: "budget" };
    }

    const dedup = await env.DB.prepare(
      "INSERT OR IGNORE INTO site_view_dedup (dedup_key, path, day, seen_at) VALUES (?, ?, ?, ?)"
    ).bind(dedupKey, path, day, now).run();
    const inserted = Number(dedup?.meta?.changes || 0) > 0;
    if (!inserted) return { ok: true, counted: false, reason: "duplicate" };

    await env.DB.prepare(
      `INSERT INTO site_views_daily (path, day, views) VALUES (?, ?, 1)
       ON CONFLICT(path, day) DO UPDATE SET views = site_views_daily.views + 1`
    ).bind(path, day).run();

    await env.DB.prepare(
      "UPDATE site_view_budget SET counted = counted + 1 WHERE visitor_hash = ? AND day = ? AND counted < ?"
    ).bind(visitorHash, day, MAX_VIEWS_PER_VISITOR_DAY).run();

    try {
      const cutoff = utcDay(Date.now() - 3 * 24 * 60 * 60 * 1000);
      await env.DB.prepare("DELETE FROM site_view_dedup WHERE day < ?").bind(cutoff).run();
      await env.DB.prepare("DELETE FROM site_view_budget WHERE day < ?").bind(cutoff).run();
    } catch {
      /* optional cleanup */
    }

    // budgetInsert unused except ensuring row exists under races
    void budgetInsert;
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
    await ensureEngagement(env);
    let rows;
    if (path) {
      const normalized = normalizeViewPath(path);
      if (!normalized || !isAllowedViewPath(normalized)) {
        return { error: "Некорректный путь.", status: 400 };
      }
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
      note: "Только просмотры страниц Project Studio Design. Внешние просмотры VC.ru/Telegram/VK сюда не входят. Сырые IP не хранятся.",
      fromDay,
      total,
      popular,
      series: path ? (byPath.get(normalizeViewPath(path))?.days || []) : []
    };
  } catch {
    return { error: "Таблицы статистики ещё не созданы.", status: 503 };
  }
}
