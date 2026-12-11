/**
 * Local Studio Hash checks against wrangler pages dev.
 * Never targets Production.
 */
const base = process.env.PSD_RUNTIME_BASE || "http://127.0.0.1:8788";
const password = process.env.PSD_RUNTIME_PASSWORD || "local-runtime-test-password";
const failures = [];

function check(name, ok, detail = "") {
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
  else console.log(`ok ${name}`);
}

async function req(path, { method = "GET", body, cookie } = {}) {
  const headers = { Origin: base };
  if (cookie) headers.Cookie = cookie;
  if (method !== "GET") headers["X-PSD-Request"] = "1";
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const json = await response.json().catch(() => null);
  const setCookie = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  return { status: response.status, json, setCookie };
}

function hashCookie(result) {
  return (result.setCookie || [])
    .map((line) => String(line).split(";")[0])
    .find((part) => part.startsWith("__Host-psd_hash=")) || "";
}

function nonce() {
  return crypto.randomUUID();
}

const first = await req("/api/studio-hash");
const cookie = hashCookie(first);
check("state", first.status === 200 && first.json?.ok && cookie, JSON.stringify(first.json));
check("disclaimer", String(first.json?.disclaimer || "").includes("не криптовалюта"));
const offer = first.json?.upgrades?.[0];
check(
  "upgrade offer",
  offer?.id === "click-power"
    && offer.cost === first.json.upgradeCost
    && offer.balance === first.json.balance
    && offer.clickPower === first.json.clickPower
    && offer.affordable === (offer.cost != null && first.json.balance >= offer.cost)
    && (offer.cost == null ? offer.shortfall == null : offer.shortfall === Math.max(0, offer.cost - first.json.balance)),
  JSON.stringify(offer)
);
const startBalance = Number(first.json?.balance || 0);
const startGlobal = Number(first.json?.globalBalance || 0);
const startLevel = Number(first.json?.level || 0);

const id = nonce();
const click = await req("/api/studio-hash/click", { method: "POST", cookie, body: { nonce: id } });
check("click", click.status === 200 && click.json.balance === startBalance + click.json.clickPower, JSON.stringify(click.json));
const replay = await req("/api/studio-hash/click", { method: "POST", cookie, body: { nonce: id } });
check("replay", replay.status === 200 && replay.json.balance === click.json.balance && replay.json.awarded == null, JSON.stringify(replay.json));

const noMarker = await fetch(`${base}/api/studio-hash/click`, {
  method: "POST",
  headers: { Origin: base, "Content-Type": "application/json" },
  body: JSON.stringify({ nonce: nonce() })
});
check("missing marker", noMarker.status === 403);

let latest = click.json;
let burstLimited = false;
for (let i = 0; i < 12; i += 1) {
  const next = await req("/api/studio-hash/click", { method: "POST", cookie, body: { nonce: nonce() } });
  if (next.status === 429) {
    burstLimited = true;
    break;
  }
  latest = next.json;
}
check("rate limit", burstLimited);

if (startLevel === 0 && startBalance === 0) {
  let guard = 0;
  while (Number(latest.balance) < Number(latest.upgradeCost) && guard < 140) {
    if (guard && guard % 7 === 0) await new Promise((resolve) => setTimeout(resolve, 1100));
    const next = await req("/api/studio-hash/click", { method: "POST", cookie, body: { nonce: nonce() } });
    if (next.status === 200) latest = next.json;
    guard += 1;
  }
  const beforeUpgrade = Number(latest.balance);
  const globalBefore = Number(latest.globalBalance);
  const bought = await req("/api/studio-hash/upgrade", { method: "POST", cookie, body: { nonce: nonce() } });
  check("upgrade", bought.status === 200 && bought.json.level === 1 && bought.json.clickPower === 2 && bought.json.balance === beforeUpgrade - 100, JSON.stringify(bought.json));
  check("global ignores spend", bought.json.globalBalance === globalBefore);
  const poor = await req("/api/studio-hash/upgrade", { method: "POST", cookie, body: { nonce: nonce() } });
  check("upgrade refused", poor.status === 400 && poor.json.level === 1, JSON.stringify(poor.json));
  latest = bought.json;
}

const again = await req("/api/studio-hash", { cookie });
check("persisted", again.status === 200 && again.json.balance === latest.balance && again.json.level === latest.level);
check("global grew", Number(again.json.globalBalance) >= startGlobal + 1);

const home = await fetch(`${base}/`);
const homeHtml = await home.text();
if (!homeHtml.includes("data-studio-hash-total")) {
  const login = await req("/api/login", { method: "POST", body: { password } });
  const session = (login.setCookie || []).map((line) => String(line).split(";")[0]).find((part) => part.startsWith("__Host-psd_session=")) || "";
  const content = await req("/api/content", { cookie: session });
  const page = content.json?.pages?.home;
  const saved = await req("/api/pages/home", { method: "PUT", cookie: session, body: page });
  check("refresh home cache", saved.status === 200, JSON.stringify(saved.json));
}

const page = await fetch(`${base}/studio-hash/`);
const pageHtml = await page.text();
check("page", page.status === 200 && pageHtml.includes("data-studio-hash") && pageHtml.includes("data-hash-phase") && pageHtml.includes("Balance of Independence"));
const refreshed = await fetch(`${base}/?hash=${Date.now()}`);
const refreshedHtml = await refreshed.text();
check("home block", refreshedHtml.includes("data-studio-hash-total") && refreshedHtml.includes("/studio-hash/"));

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("studio hash e2e ok");
