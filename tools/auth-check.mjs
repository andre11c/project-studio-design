import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { bytesToBase64, derivePasswordHash, sha256Hex } from "../functions/lib/crypto.js";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".json")) {
      return { format: "module", source: `export default ${readFileSync(new URL(url), "utf8")}`, shortCircuit: true };
    }
    return nextLoad(url, context);
  }
});

const {
  LOGIN_LOCK_MS,
  LOGIN_MAX_FAILURES,
  LOGIN_WINDOW_MS,
  RECORD_LOGIN_FAILURE_SQL,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  authorize,
  inspectPasswordConfig,
  isPublicAuthApi,
  normalizeApiPath,
  normalizePath,
  passwordConfig,
  readCookie,
  recordLoginFailure
} = await import("../functions/lib/access.js");
const { onRequest: middleware } = await import("../functions/_middleware.js");
const { onRequest: api } = await import("../functions/api/[[path]].js");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * In-memory D1 stand-in.
 * Limitation: JavaScript is single-threaded. Parallel awaits still apply Map updates
 * one at a time, so this mock cannot prove Cloudflare D1 row-lock atomicity under
 * true concurrent SQLite writers. It only verifies the SQL decision logic path.
 */
class Statement {
  constructor(db, sql, params = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }

  bind(...params) {
    return new Statement(this.db, this.sql, params);
  }

  async first() {
    return this.#runSelect()[0] || null;
  }

  async all() {
    return { results: this.#runSelect() };
  }

  async run() {
    this.#runMutate();
    return { success: true };
  }

  #runSelect() {
    const sql = this.sql.replace(/\s+/g, " ").trim();
    if (sql === RECORD_LOGIN_FAILURE_SQL) {
      return [this.#recordFailure()];
    }
    if (sql.startsWith("SELECT token_hash, admin_label, expires_at, password_version FROM sessions WHERE token_hash = ?")) {
      const row = this.db.sessions.get(this.params[0]);
      return row ? [row] : [];
    }
    if (sql.startsWith("SELECT locked_until FROM login_attempts WHERE ip = ?")) {
      const row = this.db.attempts.get(this.params[0]);
      return row ? [{ locked_until: row.locked_until }] : [];
    }
    if (sql.startsWith("SELECT ip, failures, first_failure_at, locked_until, updated_at FROM login_attempts WHERE ip = ?")) {
      const row = this.db.attempts.get(this.params[0]);
      return row ? [row] : [];
    }
    if (sql.startsWith("SELECT id, kind, status, position, body FROM records")) {
      return [...this.db.records.values()];
    }
    if (sql.startsWith("SELECT html FROM page_cache WHERE path = ?")) {
      const row = this.db.pages.get(this.params[0]);
      return row ? [row] : [];
    }
    if (sql.startsWith("SELECT path FROM page_cache")) {
      return [...this.db.pages.keys()].map((path) => ({ path }));
    }
    if (sql.startsWith("SELECT body FROM records WHERE kind = 'publication'")) {
      return [...this.db.records.values()].filter((row) => row.kind === "publication" && row.status === "published");
    }
    throw new Error(`Unsupported select: ${sql}`);
  }

  #recordFailure() {
    const [ip, nowIso, lockUntilIso, windowStartIso, maxFailures] = this.params;
    const current = this.db.attempts.get(ip);
    if (current?.locked_until && current.locked_until > nowIso) {
      const kept = { ...current, updated_at: nowIso };
      this.db.attempts.set(ip, kept);
      return kept;
    }
    const inWindow = Boolean(current?.first_failure_at && current.first_failure_at >= windowStartIso);
    const failures = inWindow ? Number(current.failures || 0) + 1 : 1;
    const first = inWindow ? current.first_failure_at : nowIso;
    const locked_until = failures >= maxFailures ? lockUntilIso : null;
    const next = { ip, failures, first_failure_at: first, locked_until, updated_at: nowIso };
    this.db.attempts.set(ip, next);
    return next;
  }

  #runMutate() {
    const sql = this.sql.replace(/\s+/g, " ").trim();
    if (sql === RECORD_LOGIN_FAILURE_SQL) {
      this.#recordFailure();
      return;
    }
    if (sql.startsWith("DELETE FROM sessions WHERE token_hash = ?")) {
      this.db.sessions.delete(this.params[0]);
      return;
    }
    if (sql.startsWith("DELETE FROM sessions WHERE expires_at < ?")) {
      for (const [key, row] of this.db.sessions) {
        if (row.expires_at < this.params[0]) this.db.sessions.delete(key);
      }
      return;
    }
    if (sql.startsWith("DELETE FROM login_attempts WHERE ip = ?")) {
      this.db.attempts.delete(this.params[0]);
      return;
    }
    if (sql.startsWith("DELETE FROM login_attempts WHERE updated_at < ?")) {
      const cutoff = this.params[0];
      const now = this.params[1];
      for (const [key, row] of this.db.attempts) {
        if (row.updated_at < cutoff && (!row.locked_until || row.locked_until < now)) this.db.attempts.delete(key);
      }
      return;
    }
    if (sql.startsWith("INSERT INTO sessions")) {
      this.db.sessions.set(this.params[0], {
        token_hash: this.params[0],
        admin_label: this.params[1],
        created_at: this.params[2],
        expires_at: this.params[3],
        password_version: this.params[4]
      });
      return;
    }
    if (sql.startsWith("INSERT INTO records")) {
      this.db.records.set(this.params[0], {
        id: this.params[0],
        kind: this.params[1],
        status: this.params[2],
        position: this.params[3],
        updated_at: this.params[4],
        body: this.params[5]
      });
      return;
    }
    if (sql.startsWith("DELETE FROM records WHERE id = ?")) {
      this.db.records.delete(this.params[0]);
      return;
    }
    if (sql.startsWith("INSERT INTO page_cache")) {
      this.db.pages.set(this.params[0], { path: this.params[0], html: this.params[1], updated_at: this.params[2] });
      return;
    }
    if (sql.startsWith("DELETE FROM page_cache WHERE path = ?")) {
      this.db.pages.delete(this.params[0]);
      return;
    }
    if (sql.startsWith("INSERT INTO media")) return;
    throw new Error(`Unsupported mutate: ${sql}`);
  }
}

function createDb() {
  const db = { sessions: new Map(), attempts: new Map(), records: new Map(), pages: new Map() };
  return {
    db,
    prepare(sql) {
      return new Statement(db, sql);
    }
  };
}

const failures = [];
function check(name, value) {
  if (!value) failures.push(name);
}

const salt = bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
const password = "correct-horse-battery";
const iterations = 100000;
const hash = await derivePasswordHash(password, salt, iterations);
const baseEnv = {
  ADMIN_PASSWORD_SALT: salt,
  ADMIN_PASSWORD_HASH: hash,
  ADMIN_PASSWORD_ITERATIONS: String(iterations),
  ADMIN_PASSWORD_VERSION: "1",
  ADMIN_LABEL: "Администратор"
};

function envWithDb(extra = {}) {
  const handle = createDb();
  return {
    env: {
      ...baseEnv,
      DB: handle,
      ASSETS: { fetch: async () => new Response("<main id=\"content\">shell</main>") },
      ...extra
    },
    handle
  };
}

function request(url, init = {}) {
  return new Request(url, init);
}

async function through(path, init = {}, runtime) {
  const req = request(`https://project-studio-design.pages.dev${path}`, init);
  const context = {
    request: req,
    env: runtime.env,
    data: {},
    params: { path: normalizeApiPath(path).replace(/^\/api\/?/, "").split("/").filter(Boolean) },
    async next() {
      if (normalizePath(path).startsWith("/api")) return api(context);
      return new Response("admin-static", { status: 200 });
    }
  };
  return middleware(context);
}

function cookieFrom(response) {
  const header = response.headers.get("set-cookie") || "";
  const match = header.match(new RegExp(`${SESSION_COOKIE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : "";
}

check("cookie name is host prefixed", SESSION_COOKIE === "__Host-psd_session");
check("path normalize collapse", normalizePath("//api//login/") === "/api/login/");
check("api path strip slash", normalizeApiPath("/api/login/") === "/api/login");
check("public login slash", isPublicAuthApi("/api/login/", "POST"));
check("public login exact", isPublicAuthApi("/api/login", "POST"));
check("get login not public", !isPublicAuthApi("/api/login", "GET"));
check("public views post", isPublicAuthApi("/api/views", "POST"));
check("public comments get", isPublicAuthApi("/api/comments", "GET"));
check("public comments post", isPublicAuthApi("/api/comments", "POST"));
check("stats not public", !isPublicAuthApi("/api/stats", "GET"));

const anonSession = await through("/api/session", { method: "GET" }, envWithDb());
check("1 anonymous session 401", anonSession.status === 401);

const anonContent = await through("/api/content", { method: "GET" }, envWithDb());
check("2 anonymous content 401", anonContent.status === 401);

const anonWrite = await through("/api/publications", {
  method: "POST",
  headers: { Origin: "https://project-studio-design.pages.dev", "X-PSD-Request": "1", "content-type": "application/json" },
  body: JSON.stringify({ title: "x", summary: "y", slug: "test-article" })
}, envWithDb());
check("3 anonymous cms write 401", anonWrite.status === 401);

const wrongRuntime = envWithDb();
const wrong = await through("/api/login", {
  method: "POST",
  headers: { Origin: "https://project-studio-design.pages.dev", "X-PSD-Request": "1", "content-type": "application/json", "CF-Connecting-IP": "203.0.113.10" },
  body: JSON.stringify({ password: "bad-password" })
}, wrongRuntime);
check("4 wrong password rejected", wrong.status === 401);
check("4 no session cookie", !cookieFrom(wrong));

const okRuntime = envWithDb();
const ok = await through("/api/login", {
  method: "POST",
  headers: { Origin: "https://project-studio-design.pages.dev", "X-PSD-Request": "1", "content-type": "application/json", "CF-Connecting-IP": "203.0.113.11" },
  body: JSON.stringify({ password })
}, okRuntime);
const token = cookieFrom(ok);
const okBody = await ok.json();
check("5 login ok", ok.status === 200 && Boolean(token));
check("5 no expiresAt in body", okBody.expiresAt === undefined);
check("5 host cookie header", (ok.headers.get("set-cookie") || "").includes("__Host-psd_session="));
check("5 cookie flags", /HttpOnly/i.test(ok.headers.get("set-cookie") || "") && /Secure/i.test(ok.headers.get("set-cookie") || "") && /SameSite=Strict/i.test(ok.headers.get("set-cookie") || ""));
check("5 session stored as hash", okRuntime.handle.db.sessions.has(await sha256Hex(token)));
check("5 password version stored", okRuntime.handle.db.sessions.get(await sha256Hex(token)).password_version === "1");

const authed = await through("/api/session", {
  method: "GET",
  headers: { Cookie: `${SESSION_COOKIE}=${token}` }
}, okRuntime);
check("6 valid session access", authed.status === 200 && (await authed.json()).email === "Администратор");

const forged = await through("/api/session", {
  method: "GET",
  headers: { Cookie: `${SESSION_COOKIE}=forged-token-value` }
}, okRuntime);
check("7 forged cookie rejected", forged.status === 401);

const expiredRuntime = envWithDb();
const expiredLogin = await through("/api/login", {
  method: "POST",
  headers: { Origin: "https://project-studio-design.pages.dev", "X-PSD-Request": "1", "content-type": "application/json", "CF-Connecting-IP": "203.0.113.12" },
  body: JSON.stringify({ password })
}, expiredRuntime);
const expiredToken = cookieFrom(expiredLogin);
const expiredHash = await sha256Hex(expiredToken);
expiredRuntime.handle.db.sessions.get(expiredHash).expires_at = new Date(Date.now() - 1000).toISOString();
const expired = await through("/api/session", {
  method: "GET",
  headers: { Cookie: `${SESSION_COOKIE}=${expiredToken}` }
}, expiredRuntime);
check("8 expired session rejected", expired.status === 401);
check("8 expired session removed", !expiredRuntime.handle.db.sessions.has(expiredHash));

const logoutRuntime = envWithDb();
const logoutLogin = await through("/api/login", {
  method: "POST",
  headers: { Origin: "https://project-studio-design.pages.dev", "X-PSD-Request": "1", "content-type": "application/json", "CF-Connecting-IP": "203.0.113.13" },
  body: JSON.stringify({ password })
}, logoutRuntime);
const logoutToken = cookieFrom(logoutLogin);
const logoutHash = await sha256Hex(logoutToken);
const loggedOut = await through("/api/logout", {
  method: "POST",
  headers: { Origin: "https://project-studio-design.pages.dev", "X-PSD-Request": "1", "content-type": "application/json", Cookie: `${SESSION_COOKIE}=${logoutToken}` },
  body: "{}"
}, logoutRuntime);
check("9 logout clears store", loggedOut.status === 200 && !logoutRuntime.handle.db.sessions.has(logoutHash));
check("9 logout clears host cookie", (loggedOut.headers.get("set-cookie") || "").includes(`${SESSION_COOKIE}=`) && /Max-Age=0/i.test(loggedOut.headers.get("set-cookie") || ""));
const reuse = await through("/api/session", {
  method: "GET",
  headers: { Cookie: `${SESSION_COOKIE}=${logoutToken}` }
}, logoutRuntime);
check("10 old token rejected", reuse.status === 401);

const csrf = await through("/api/login", {
  method: "POST",
  headers: { Origin: "https://evil.test", "X-PSD-Request": "1", "content-type": "application/json" },
  body: JSON.stringify({ password })
}, envWithDb());
check("11 foreign origin 403", csrf.status === 403);

const parallelRuntime = envWithDb();
await Promise.all(Array.from({ length: 10 }, () => recordLoginFailure(parallelRuntime.env, "203.0.113.77", Date.now())));
const parallel = parallelRuntime.handle.db.attempts.get("203.0.113.77");
check("parallel failures stop at lock threshold", parallel.failures === LOGIN_MAX_FAILURES);
check("parallel lock set at threshold", Boolean(parallel.locked_until));

const lockRuntime = envWithDb();
for (let index = 0; index < LOGIN_MAX_FAILURES; index += 1) {
  await through("/api/login", {
    method: "POST",
    headers: { Origin: "https://project-studio-design.pages.dev", "X-PSD-Request": "1", "content-type": "application/json", "CF-Connecting-IP": "203.0.113.50" },
    body: JSON.stringify({ password: "wrong" })
  }, lockRuntime);
}
const lockedRow = lockRuntime.handle.db.attempts.get("203.0.113.50");
const lockedUntil = lockedRow.locked_until;
const locked = await through("/api/login", {
  method: "POST",
  headers: { Origin: "https://project-studio-design.pages.dev", "X-PSD-Request": "1", "content-type": "application/json", "CF-Connecting-IP": "203.0.113.50" },
  body: JSON.stringify({ password })
}, lockRuntime);
check("12 lockout blocks correct password", locked.status === 429);
await recordLoginFailure(lockRuntime.env, "203.0.113.50", Date.now());
check("12 active lock preserved", lockRuntime.handle.db.attempts.get("203.0.113.50").locked_until === lockedUntil);
check("12 lock duration", Date.parse(lockedUntil) - Date.now() <= LOGIN_LOCK_MS && Date.parse(lockedUntil) > Date.now());

const versionRuntime = envWithDb();
const versionLogin = await through("/api/login", {
  method: "POST",
  headers: { Origin: "https://project-studio-design.pages.dev", "X-PSD-Request": "1", "content-type": "application/json", "CF-Connecting-IP": "203.0.113.60" },
  body: JSON.stringify({ password })
}, versionRuntime);
const versionToken = cookieFrom(versionLogin);
versionRuntime.env.ADMIN_PASSWORD_VERSION = "2";
const stale = await authorize(request("https://project-studio-design.pages.dev/api/session", {
  headers: { Cookie: `${SESSION_COOKIE}=${versionToken}` }
}), versionRuntime.env);
check("password version mismatch rejected", stale.ok === false);
check("password version session deleted", !versionRuntime.handle.db.sessions.has(await sha256Hex(versionToken)));

check("bad salt rejected", passwordConfig({ ...baseEnv, ADMIN_PASSWORD_SALT: bytesToBase64(new Uint8Array(8)) }) === null);
check("bad hash rejected", passwordConfig({ ...baseEnv, ADMIN_PASSWORD_HASH: bytesToBase64(new Uint8Array(16)) }) === null);
check("bad iterations rejected", passwordConfig({ ...baseEnv, ADMIN_PASSWORD_ITERATIONS: "999" }) === null);
check("valid secrets accepted", passwordConfig(baseEnv) !== null);

const inspectMissingSalt = inspectPasswordConfig({ ...baseEnv, ADMIN_PASSWORD_SALT: "" });
check("inspect missing salt", !inspectMissingSalt.ok && inspectMissingSalt.detail === "cfg_salt_missing");
const inspectInvalidSalt = inspectPasswordConfig({ ...baseEnv, ADMIN_PASSWORD_SALT: "%%%not-base64%%%" });
check("inspect invalid salt", !inspectInvalidSalt.ok && inspectInvalidSalt.detail === "cfg_salt_invalid");
const inspectShortSalt = inspectPasswordConfig({ ...baseEnv, ADMIN_PASSWORD_SALT: bytesToBase64(new Uint8Array(8)) });
check("inspect short salt", !inspectShortSalt.ok && inspectShortSalt.detail === "cfg_salt_length");
const inspectMissingHash = inspectPasswordConfig({ ...baseEnv, ADMIN_PASSWORD_HASH: "   " });
check("inspect missing hash", !inspectMissingHash.ok && inspectMissingHash.detail === "cfg_hash_missing");
const inspectInvalidHash = inspectPasswordConfig({ ...baseEnv, ADMIN_PASSWORD_HASH: "%%%not-base64%%%" });
check("inspect invalid hash", !inspectInvalidHash.ok && inspectInvalidHash.detail === "cfg_hash_invalid");
const inspectShortHash = inspectPasswordConfig({ ...baseEnv, ADMIN_PASSWORD_HASH: bytesToBase64(new Uint8Array(16)) });
check("inspect short hash", !inspectShortHash.ok && inspectShortHash.detail === "cfg_hash_length");
const inspectBadIter = inspectPasswordConfig({ ...baseEnv, ADMIN_PASSWORD_ITERATIONS: "999" });
check("inspect bad iterations", !inspectBadIter.ok && inspectBadIter.detail === "cfg_iterations_invalid");
const inspectHighIter = inspectPasswordConfig({ ...baseEnv, ADMIN_PASSWORD_ITERATIONS: "210000" });
check("inspect workers pbkdf2 cap", !inspectHighIter.ok && inspectHighIter.detail === "cfg_iterations_invalid");
const inspectOk = inspectPasswordConfig(baseEnv);
check("inspect valid config", inspectOk.ok === true && Boolean(inspectOk.config));
check("inspect failure omits secrets", !("salt" in inspectMissingSalt) && !("hash" in inspectMissingSalt) && !("config" in inspectMissingSalt));

async function loginDiag(extraEnv, passwordValue = password) {
  return through("/api/login", {
    method: "POST",
    headers: {
      Origin: "https://project-studio-design.pages.dev",
      "X-PSD-Request": "1",
      "content-type": "application/json",
      "CF-Connecting-IP": "203.0.113.90"
    },
    body: JSON.stringify({ password: passwordValue })
  }, envWithDb(extraEnv));
}

function captureLogs(run) {
  const lines = [];
  const original = console.log;
  console.log = (...args) => {
    lines.push(args.map((value) => String(value)).join(" "));
  };
  return Promise.resolve()
    .then(run)
    .finally(() => {
      console.log = original;
    })
    .then((result) => ({ result, lines }));
}

async function expectAuthConfig(extraEnv, expectedDetail) {
  const { result, lines } = await captureLogs(() => loginDiag(extraEnv));
  const body = await result.json();
  const text = JSON.stringify(body);
  const logLine = lines.find((line) => line.includes('"psd_auth":"auth_config"'));
  let parsedLog = null;
  try {
    parsedLog = logLine ? JSON.parse(logLine) : null;
  } catch {
    parsedLog = null;
  }
  check(`login auth_config ${expectedDetail}`, result.status === 503
    && body.code === "auth_config"
    && body.detail === undefined
    && !Object.prototype.hasOwnProperty.call(body, "detail")
    && parsedLog
    && parsedLog.psd_auth === "auth_config"
    && parsedLog.detail === expectedDetail
    && !text.includes(password)
    && !text.includes(salt)
    && !text.includes(hash)
    && !lines.some((line) => line.includes(password) || line.includes(salt) || line.includes(hash)));
}

await expectAuthConfig({ ADMIN_PASSWORD_SALT: "" }, "cfg_salt_missing");
await expectAuthConfig({ ADMIN_PASSWORD_SALT: "%%%not-base64%%%" }, "cfg_salt_invalid");
await expectAuthConfig({ ADMIN_PASSWORD_SALT: bytesToBase64(new Uint8Array(8)) }, "cfg_salt_length");
await expectAuthConfig({ ADMIN_PASSWORD_HASH: "" }, "cfg_hash_missing");
await expectAuthConfig({ ADMIN_PASSWORD_HASH: "%%%not-base64%%%" }, "cfg_hash_invalid");
await expectAuthConfig({ ADMIN_PASSWORD_HASH: bytesToBase64(new Uint8Array(16)) }, "cfg_hash_length");
await expectAuthConfig({ ADMIN_PASSWORD_ITERATIONS: "999" }, "cfg_iterations_invalid");
await expectAuthConfig({ ADMIN_PASSWORD_ITERATIONS: "210000" }, "cfg_iterations_invalid");

const runtimeFail = envWithDb();
const realPrepare = runtimeFail.env.DB.prepare.bind(runtimeFail.env.DB);
runtimeFail.env.DB.prepare = (sql) => {
  if (String(sql).includes("DELETE FROM sessions WHERE expires_at")) {
    return {
      bind() { return this; },
      async run() { throw new Error("simulated-d1-failure"); },
      async first() { throw new Error("simulated-d1-failure"); },
      async all() { throw new Error("simulated-d1-failure"); }
    };
  }
  return realPrepare(sql);
};
const { result: runtimeResponse, lines: runtimeLogs } = await captureLogs(() => through("/api/login", {
  method: "POST",
  headers: {
    Origin: "https://project-studio-design.pages.dev",
    "X-PSD-Request": "1",
    "content-type": "application/json",
    "CF-Connecting-IP": "203.0.113.91"
  },
  body: JSON.stringify({ password })
}, runtimeFail));
const runtimeBody = await runtimeResponse.json();
const runtimeText = JSON.stringify(runtimeBody);
const runtimeLogLine = runtimeLogs.find((line) => line.includes('"psd_auth":"auth_runtime"'));
let runtimeParsedLog = null;
try {
  runtimeParsedLog = runtimeLogLine ? JSON.parse(runtimeLogLine) : null;
} catch {
  runtimeParsedLog = null;
}
check("login auth_runtime on d1 throw", runtimeResponse.status === 503 && runtimeBody.code === "auth_runtime");
check("runtime response hides stage keeps logs", runtimeBody.stage === undefined
  && !Object.prototype.hasOwnProperty.call(runtimeBody, "stage")
  && runtimeBody.detail === undefined
  && !Object.prototype.hasOwnProperty.call(runtimeBody, "detail")
  && !runtimeText.includes(password)
  && !runtimeText.includes(salt)
  && !runtimeText.includes(hash)
  && !runtimeText.includes("simulated-d1-failure")
  && runtimeParsedLog
  && runtimeParsedLog.psd_auth === "auth_runtime"
  && runtimeParsedLog.stage === "auth_cleanup"
  && !runtimeLogs.some((line) => line.includes(password) || line.includes(salt) || line.includes(hash)));

const slashLogin = await through("/api/login/", {
  method: "POST",
  headers: { Origin: "https://project-studio-design.pages.dev", "X-PSD-Request": "1", "content-type": "application/json", "CF-Connecting-IP": "203.0.113.70" },
  body: JSON.stringify({ password })
}, envWithDb());
check("login trailing slash allowed", slashLogin.status === 200 && Boolean(cookieFrom(slashLogin)));

const headAdmin = await through("/admin/", { method: "HEAD" }, envWithDb());
check("head admin not treated as public shell", headAdmin.status === 401);

const getLogin = await through("/api/login", { method: "GET" }, envWithDb());
check("get login rejected", getLogin.status === 401);

const publicAdmin = await through("/admin/", { method: "GET" }, envWithDb());
check("admin shell public", publicAdmin.status === 200 && (await publicAdmin.text()) === "admin-static");

const makePassword = await new Promise((resolve) => {
  const child = spawn(process.execPath, [join(root, "tools/make-password.mjs"), "should-not-work"], { cwd: root });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  child.on("close", (code) => resolve({ code, stderr }));
});
check("make-password rejects argv", makePassword.code === 1 && /аргументы/i.test(makePassword.stderr));

const makePasswordPipe = await new Promise((resolve) => {
  const child = spawn(process.execPath, [join(root, "tools/make-password.mjs")], { cwd: root });
  let stdout = "";
  child.stdout.on("data", (chunk) => { stdout += chunk; });
  child.stdin.write("piped-password-ok\n");
  child.stdin.write("piped-password-ok\n");
  child.stdin.end();
  child.on("close", (code) => resolve({ code, stdout }));
});
check("make-password stdin secrets only", makePasswordPipe.code === 0
  && /ADMIN_PASSWORD_SALT=/.test(makePasswordPipe.stdout)
  && /ADMIN_PASSWORD_VERSION=1/.test(makePasswordPipe.stdout)
  && !/piped-password-ok/.test(makePasswordPipe.stdout));

check("cookie reader works", readCookie(request("https://x", { headers: { Cookie: `${SESSION_COOKIE}=abc` } }), SESSION_COOKIE) === "abc");
check("session ttl configured", SESSION_TTL_MS === 12 * 60 * 60 * 1000);
check("window configured", LOGIN_WINDOW_MS === 15 * 60 * 1000);

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("auth checks ok");
console.log("note: in-memory D1 mock is single-threaded and does not prove Cloudflare D1 concurrency");
