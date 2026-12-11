import { sha256Hex } from "./crypto.js";

export const STUDIO_HASH = {
  name: "Studio Hash",
  unit: "SH",
  basePower: 1,
  powerPerLevel: 1,
  baseUpgradeCost: 100,
  costGrowth: 1.65,
  maxClicksPerSecond: 8,
  disclaimer: "Studio Hash — игровая единица Project Studio Design. Это не криптовалюта, не деньги и не финансовое обязательство."
};

const COOKIE = "__Host-psd_hash";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 400;

export function clickPower(level) {
  const safe = Number.isInteger(level) && level >= 0 ? level : 0;
  return STUDIO_HASH.basePower + safe * STUDIO_HASH.powerPerLevel;
}

export function upgradeCost(level) {
  const safe = Number.isInteger(level) && level >= 0 ? level : 0;
  const raw = STUDIO_HASH.baseUpgradeCost * (STUDIO_HASH.costGrowth ** safe);
  if (!Number.isFinite(raw) || raw > Number.MAX_SAFE_INTEGER) return null;
  return Math.round(raw);
}

function json(body, status = 200, cookie) {
  const headers = { "cache-control": "no-store" };
  if (cookie) headers["set-cookie"] = cookie;
  return Response.json(body, { status, headers });
}

function readCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    return decodeURIComponent(part.slice(index + 1).trim());
  }
  return "";
}

function cookieHeader(token) {
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${COOKIE_MAX_AGE}`;
}

async function ensureSchema(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS studio_hash_players (
    id TEXT PRIMARY KEY,
    balance INTEGER NOT NULL DEFAULT 0,
    total_earned INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 0,
    window_start INTEGER NOT NULL DEFAULT 0,
    window_count INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS studio_hash_nonces (
    nonce TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`).run();
}

async function globalTotal(env) {
  const row = await env.DB.prepare(
    "SELECT COALESCE(SUM(total_earned), 0) AS total, COUNT(*) AS players FROM studio_hash_players"
  ).first();
  return {
    total: Number(row?.total || 0),
    players: Number(row?.players || 0)
  };
}

export function upgradeView(level, balance) {
  const safeLevel = Number.isInteger(level) && level >= 0 ? level : 0;
  const amount = Number.isFinite(Number(balance)) ? Math.trunc(Number(balance)) : 0;
  const cost = upgradeCost(safeLevel);
  const shortfall = cost == null ? null : Math.max(0, cost - amount);
  return {
    id: "click-power",
    title: "Мощность клика",
    effect: "Каждый купленный уровень добавляет 1 SH к следующему клику.",
    level: safeLevel,
    clickPower: clickPower(safeLevel),
    nextClickPower: cost == null ? null : clickPower(safeLevel + 1),
    cost,
    balance: amount,
    affordable: cost != null && amount >= cost,
    shortfall
  };
}

function publicState(player, globals) {
  const level = Number(player.level || 0);
  const balance = Number(player.balance || 0);
  const next = upgradeCost(level);
  return {
    ok: true,
    unit: STUDIO_HASH.unit,
    disclaimer: STUDIO_HASH.disclaimer,
    balance,
    totalEarned: Number(player.total_earned || 0),
    level,
    clickPower: clickPower(level),
    upgradeCost: next,
    globalBalance: globals.total,
    players: globals.players,
    upgrades: [upgradeView(level, balance)]
  };
}

async function loadPlayer(env, id) {
  return env.DB.prepare(
    "SELECT id, balance, total_earned, level, window_start, window_count FROM studio_hash_players WHERE id = ?"
  ).bind(id).first();
}

async function identity(request, env) {
  let token = readCookie(request, COOKIE);
  let fresh = false;
  if (!/^[0-9a-f-]{36}$/i.test(token)) {
    token = crypto.randomUUID();
    fresh = true;
  }
  const id = await sha256Hex(token);
  let player = await loadPlayer(env, id);
  if (!player) {
    const now = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO studio_hash_players (id, balance, total_earned, level, window_start, window_count, updated_at) VALUES (?, 0, 0, 0, 0, 0, ?)"
    ).bind(id, now).run();
    player = await loadPlayer(env, id);
    fresh = true;
  }
  return { id, player, cookie: fresh ? cookieHeader(token) : "" };
}

function allowClick(player, nowMs) {
  const start = Number(player.window_start || 0);
  const count = Number(player.window_count || 0);
  if (!start || nowMs - start >= 1000) return { start: nowMs, count: 1 };
  if (count >= STUDIO_HASH.maxClicksPerSecond) return null;
  return { start, count: count + 1 };
}

export async function handleStudioHash(request, env, action) {
  if (!env.DB) return json({ error: "База D1 ещё не подключена." }, 503);
  try {
    await ensureSchema(env);
  } catch {
    return json({ error: "Таблица Studio Hash ещё не создана." }, 503);
  }

  const method = request.method.toUpperCase();
  if (method === "GET" && !action) {
    const who = await identity(request, env);
    const globals = await globalTotal(env);
    return json(publicState(who.player, globals), 200, who.cookie);
  }

  if (method !== "POST" || (action !== "click" && action !== "upgrade")) {
    return json({ error: "Операция не найдена.", code: "unknown_operation" }, 404);
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const nonce = String(body?.nonce || "");
  if (!/^[0-9a-f-]{36}$/i.test(nonce)) {
    return json({ error: "Нужен одноразовый идентификатор запроса." }, 400);
  }

  const who = await identity(request, env);
  const now = new Date().toISOString();
  const nowMs = Date.now();

  if (action === "click") {
    const window = allowClick(who.player, nowMs);
    if (!window) {
      const globals = await globalTotal(env);
      return json({ ...publicState(who.player, globals), error: "Слишком частые клики. Подождите секунду." }, 429, who.cookie);
    }
    const claimed = await env.DB.prepare(
      "INSERT OR IGNORE INTO studio_hash_nonces (nonce, player_id, created_at) VALUES (?, ?, ?)"
    ).bind(nonce, who.id, now).run();
    if (!(Number(claimed?.meta?.changes || 0) > 0)) {
      const current = await loadPlayer(env, who.id);
      const globals = await globalTotal(env);
      return json(publicState(current, globals), 200, who.cookie);
    }
    const power = clickPower(Number(who.player.level || 0));
    await env.DB.prepare(
      `UPDATE studio_hash_players
       SET balance = balance + ?, total_earned = total_earned + ?, window_start = ?, window_count = ?, updated_at = ?
       WHERE id = ? AND level = ?`
    ).bind(power, power, window.start, window.count, now, who.id, who.player.level).run();
    const current = await loadPlayer(env, who.id);
    const globals = await globalTotal(env);
    return json({ ...publicState(current, globals), awarded: power }, 200, who.cookie);
  }

  const level = Number(who.player.level || 0);
  const cost = upgradeCost(level);
  if (cost == null) return json({ error: "Дальнейшее улучшение сейчас недоступно." }, 400, who.cookie);
  if (Number(who.player.balance || 0) < cost) {
    const globals = await globalTotal(env);
    return json({ ...publicState(who.player, globals), error: "Недостаточно SH для улучшения." }, 400, who.cookie);
  }
  const claimed = await env.DB.prepare(
    "INSERT OR IGNORE INTO studio_hash_nonces (nonce, player_id, created_at) VALUES (?, ?, ?)"
  ).bind(nonce, who.id, now).run();
  if (!(Number(claimed?.meta?.changes || 0) > 0)) {
    const current = await loadPlayer(env, who.id);
    const globals = await globalTotal(env);
    return json(publicState(current, globals), 200, who.cookie);
  }
  const updated = await env.DB.prepare(
    `UPDATE studio_hash_players
     SET balance = balance - ?, level = level + 1, updated_at = ?
     WHERE id = ? AND level = ? AND balance >= ?`
  ).bind(cost, now, who.id, level, cost).run();
  if (!updated.meta?.changes) {
    const current = await loadPlayer(env, who.id);
    const globals = await globalTotal(env);
    return json({ ...publicState(current, globals), error: "Улучшение не применено. Баланс или уровень уже изменились." }, 409, who.cookie);
  }
  const current = await loadPlayer(env, who.id);
  const globals = await globalTotal(env);
  return json({ ...publicState(current, globals), spent: cost }, 200, who.cookie);
}
