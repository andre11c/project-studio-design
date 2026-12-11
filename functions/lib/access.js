import { decodeBase64Secret, derivePasswordHash, randomToken, sha256Hex, timingSafeEqual } from "./crypto.js";

export const SESSION_COOKIE = "__Host-psd_session";
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LOCK_MS = 30 * 60 * 1000;
export const LOGIN_MAX_FAILURES = 5;
// Hosted Cloudflare Workers reject PBKDF2 above 100000 iterations (NotSupportedError).
const DEFAULT_ITERATIONS = 100000;
const MAX_ITERATIONS = 100000;
const DEFAULT_PASSWORD_VERSION = "1";

export const RECORD_LOGIN_FAILURE_SQL = `
INSERT INTO login_attempts (ip, failures, first_failure_at, locked_until, updated_at)
VALUES (?1, 1, ?2, CASE WHEN 1 >= ?5 THEN ?3 ELSE NULL END, ?2)
ON CONFLICT(ip) DO UPDATE SET
  failures = CASE
    WHEN login_attempts.locked_until IS NOT NULL AND login_attempts.locked_until > excluded.updated_at
      THEN login_attempts.failures
    WHEN login_attempts.first_failure_at IS NOT NULL AND login_attempts.first_failure_at >= ?4
      THEN login_attempts.failures + 1
    ELSE 1
  END,
  first_failure_at = CASE
    WHEN login_attempts.locked_until IS NOT NULL AND login_attempts.locked_until > excluded.updated_at
      THEN login_attempts.first_failure_at
    WHEN login_attempts.first_failure_at IS NOT NULL AND login_attempts.first_failure_at >= ?4
      THEN login_attempts.first_failure_at
    ELSE excluded.first_failure_at
  END,
  locked_until = CASE
    WHEN login_attempts.locked_until IS NOT NULL AND login_attempts.locked_until > excluded.updated_at
      THEN login_attempts.locked_until
    WHEN (
      CASE
        WHEN login_attempts.first_failure_at IS NOT NULL AND login_attempts.first_failure_at >= ?4
          THEN login_attempts.failures + 1
        ELSE 1
      END
    ) >= ?5
      THEN ?3
    ELSE NULL
  END,
  updated_at = excluded.updated_at
RETURNING failures, locked_until, first_failure_at
`.replace(/\s+/g, " ").trim();

function json(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...headers }
  });
}

export function clientIp(request) {
  return String(request.headers.get("CF-Connecting-IP") || "").trim() || "unknown";
}

export function normalizePath(pathname) {
  let path = String(pathname || "/").replace(/\\/g, "/");
  if (!path.startsWith("/")) path = `/${path}`;
  const parts = [];
  for (const segment of path.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      parts.pop();
      continue;
    }
    try {
      parts.push(decodeURIComponent(segment));
    } catch {
      parts.push(segment);
    }
  }
  const trailing = path.endsWith("/") && parts.length > 0 ? "/" : "";
  return `/${parts.join("/")}${trailing}`;
}

export function normalizeApiPath(pathname) {
  let path = normalizePath(pathname);
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path;
}

export function readCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    if (key !== name) continue;
    return decodeURIComponent(part.slice(index + 1).trim());
  }
  return "";
}

export function sessionCookieHeader(token, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSeconds}`;
}

export function clearSessionCookieHeader() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

export function passwordVersion(env) {
  const value = String(env.ADMIN_PASSWORD_VERSION || DEFAULT_PASSWORD_VERSION).trim();
  return value || DEFAULT_PASSWORD_VERSION;
}

function secretPresent(value) {
  return String(value ?? "").trim().length > 0;
}

/**
 * Validates password secrets without returning or logging secret values.
 * On success: { ok: true, config }.
 * On failure: { ok: false, detail } with a static cfg_* code only.
 */
export function inspectPasswordConfig(env) {
  if (!secretPresent(env.ADMIN_PASSWORD_SALT)) {
    return { ok: false, detail: "cfg_salt_missing" };
  }
  const saltBytes = decodeBase64Secret(env.ADMIN_PASSWORD_SALT);
  if (!saltBytes) {
    return { ok: false, detail: "cfg_salt_invalid" };
  }
  if (saltBytes.byteLength < 16) {
    return { ok: false, detail: "cfg_salt_length" };
  }

  if (!secretPresent(env.ADMIN_PASSWORD_HASH)) {
    return { ok: false, detail: "cfg_hash_missing" };
  }
  const hashBytes = decodeBase64Secret(env.ADMIN_PASSWORD_HASH);
  if (!hashBytes) {
    return { ok: false, detail: "cfg_hash_invalid" };
  }
  if (hashBytes.byteLength !== 32) {
    return { ok: false, detail: "cfg_hash_length" };
  }

  const iterationsRaw = env.ADMIN_PASSWORD_ITERATIONS;
  const iterations = iterationsRaw === undefined || iterationsRaw === null || iterationsRaw === ""
    ? DEFAULT_ITERATIONS
    : Number(iterationsRaw);
  if (!Number.isInteger(iterations) || iterations < 100000 || iterations > MAX_ITERATIONS) {
    return { ok: false, detail: "cfg_iterations_invalid" };
  }

  return {
    ok: true,
    config: {
      salt: String(env.ADMIN_PASSWORD_SALT).trim(),
      hash: String(env.ADMIN_PASSWORD_HASH).trim(),
      iterations,
      version: passwordVersion(env)
    }
  };
}

export function passwordConfig(env) {
  const inspected = inspectPasswordConfig(env);
  return inspected.ok ? inspected.config : null;
}

function logAuthDiag(payload) {
  console.log(JSON.stringify(payload));
}

export function adminLabel(env) {
  return String(env.ADMIN_LABEL || "Администратор").trim().slice(0, 120) || "Администратор";
}

async function deleteSession(env, tokenHash) {
  try {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
  } catch {
    /* ignore */
  }
}

export async function authorize(request, env) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || !env.DB) return { ok: false, status: 401 };
  const tokenHash = await sha256Hex(token);
  const version = passwordVersion(env);
  let row;
  try {
    row = await env.DB.prepare("SELECT token_hash, admin_label, expires_at, password_version FROM sessions WHERE token_hash = ?")
      .bind(tokenHash)
      .first();
  } catch {
    return { ok: false, status: 401 };
  }
  if (!row) return { ok: false, status: 401 };
  if (String(row.password_version || "") !== version) {
    await deleteSession(env, tokenHash);
    return { ok: false, status: 401 };
  }
  const expires = Date.parse(row.expires_at);
  if (!Number.isFinite(expires) || expires <= Date.now()) {
    await deleteSession(env, tokenHash);
    return { ok: false, status: 401 };
  }
  return { ok: true, email: String(row.admin_label || adminLabel(env)), tokenHash };
}

async function cleanupAuthTables(env) {
  const now = new Date().toISOString();
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now).run();
  await env.DB.prepare("DELETE FROM login_attempts WHERE updated_at < ? AND (locked_until IS NULL OR locked_until < ?)")
    .bind(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(), now)
    .run();
}

async function isIpLocked(env, ip, now) {
  const attempt = await env.DB.prepare("SELECT locked_until FROM login_attempts WHERE ip = ?").bind(ip).first();
  return Boolean(attempt?.locked_until && Date.parse(attempt.locked_until) > now);
}

/**
 * Atomically records a failed login for an IP inside one D1 UPSERT.
 * failures is incremented with `failures + 1` in SQL, never in JavaScript.
 * An active locked_until is preserved and not reset by concurrent requests.
 */
export async function recordLoginFailure(env, ip, now = Date.now()) {
  const nowIso = new Date(now).toISOString();
  const lockUntilIso = new Date(now + LOGIN_LOCK_MS).toISOString();
  const windowStartIso = new Date(now - LOGIN_WINDOW_MS).toISOString();
  return env.DB.prepare(RECORD_LOGIN_FAILURE_SQL)
    .bind(ip, nowIso, lockUntilIso, windowStartIso, LOGIN_MAX_FAILURES)
    .first();
}

export async function login(request, env) {
  if (!env.DB) return json({ error: "База D1 ещё не подключена." }, 503);
  const inspected = inspectPasswordConfig(env);
  if (!inspected.ok) {
    logAuthDiag({ psd_auth: "auth_config", detail: inspected.detail });
    return json({ error: "Вход временно недоступен.", code: "auth_config" }, 503);
  }
  const config = inspected.config;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Не удалось прочитать данные входа." }, 400);
  }
  const password = String(body?.password || "");
  if (!password || password.length > 200) {
    return json({ error: "Неверный пароль или вход временно недоступен." }, 401);
  }

  const ip = clientIp(request);
  const now = Date.now();
  let stage = "auth_cleanup";
  try {
    await cleanupAuthTables(env);
    stage = "auth_lock_check";
    if (await isIpLocked(env, ip, now)) {
      return json({ error: "Неверный пароль или вход временно недоступен." }, 429);
    }

    stage = "auth_password_derive";
    const derived = await derivePasswordHash(password, config.salt, config.iterations);
    const valid = timingSafeEqual(derived, config.hash);
    if (!valid) {
      stage = "auth_failure_record";
      const row = await recordLoginFailure(env, ip, now);
      const locked = Boolean(row?.locked_until && Date.parse(row.locked_until) > now);
      return json({ error: "Неверный пароль или вход временно недоступен." }, locked ? 429 : 401);
    }

    stage = "auth_session_create";
    await env.DB.prepare("DELETE FROM login_attempts WHERE ip = ?").bind(ip).run();
    const token = randomToken(32);
    const tokenHash = await sha256Hex(token);
    const label = adminLabel(env);
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + SESSION_TTL_MS).toISOString();
    await env.DB.prepare(
      "INSERT INTO sessions (token_hash, admin_label, created_at, expires_at, password_version) VALUES (?, ?, ?, ?, ?)"
    ).bind(tokenHash, label, createdAt, expiresAt, config.version).run();

    return json(
      { ok: true, email: label },
      200,
      { "set-cookie": sessionCookieHeader(token, Math.floor(SESSION_TTL_MS / 1000)) }
    );
  } catch (error) {
    const message = error && typeof error.message === "string" ? error.message.slice(0, 160) : "unknown";
    logAuthDiag({ psd_auth: "auth_runtime", stage, message });
    // Keep stage in server logs only — do not leak internal failure stages to clients.
    return json({ error: "Вход временно недоступен.", code: "auth_runtime" }, 503);
  }
}

export async function logout(request, env) {
  const headers = { "set-cookie": clearSessionCookieHeader() };
  const token = readCookie(request, SESSION_COOKIE);
  if (token && env.DB) {
    const tokenHash = await sha256Hex(token);
    await deleteSession(env, tokenHash);
  }
  return json({ ok: true }, 200, headers);
}

export function isPublicAdminAsset(path) {
  const normalized = normalizePath(path);
  return normalized === "/admin" || normalized === "/admin/" || normalized === "/admin/index.html"
    || normalized === "/admin/admin.css" || normalized === "/admin/admin.js";
}

export function isPublicAuthApi(path, method) {
  const normalizedPath = normalizeApiPath(path);
  const normalizedMethod = method.toUpperCase();
  return (normalizedPath === "/api/login" && normalizedMethod === "POST")
    || (normalizedPath === "/api/logout" && normalizedMethod === "POST")
    || (normalizedPath === "/api/views" && normalizedMethod === "POST")
    || (normalizedPath === "/api/comments" && (normalizedMethod === "GET" || normalizedMethod === "POST"))
    || (normalizedPath === "/api/studio-hash" && normalizedMethod === "GET")
    || (normalizedPath === "/api/studio-hash/click" && normalizedMethod === "POST")
    || (normalizedPath === "/api/studio-hash/upgrade" && normalizedMethod === "POST");
}
