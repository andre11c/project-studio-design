const certCache = { at: 0, team: "", keys: [] };

function bytes(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) out[index] = binary.charCodeAt(index);
  return out;
}

function jsonPart(part) {
  return JSON.parse(new TextDecoder().decode(bytes(part)));
}

async function certs(team) {
  if (certCache.team === team && Date.now() - certCache.at < 60 * 60 * 1000 && certCache.keys.length) {
    return certCache.keys;
  }
  const response = await fetch(`https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`);
  if (!response.ok) return [];
  const data = await response.json();
  certCache.team = team;
  certCache.at = Date.now();
  certCache.keys = Array.isArray(data.keys) ? data.keys : [];
  return certCache.keys;
}

export async function authorize(request, env) {
  const team = String(env.CF_ACCESS_TEAM_DOMAIN || "");
  const audience = String(env.CF_ACCESS_AUD || "");
  const allow = String(env.ADMIN_EMAIL || "").toLowerCase();
  if (!/^[a-z0-9-]+$/i.test(team) || !audience || !allow) {
    return { ok: false, status: 401 };
  }
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return { ok: false, status: 401 };
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, status: 401 };
  let header;
  let payload;
  try {
    header = jsonPart(parts[0]);
    payload = jsonPart(parts[1]);
  } catch {
    return { ok: false, status: 401 };
  }
  if (header.alg !== "RS256") return { ok: false, status: 401 };
  if (payload.iss !== `https://${team}.cloudflareaccess.com`) return { ok: false, status: 401 };
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(audience)) return { ok: false, status: 401 };
  if (!payload.exp || payload.exp * 1000 < Date.now()) return { ok: false, status: 401 };
  const email = String(payload.email || "").toLowerCase();
  if (email !== allow) return { ok: false, status: 403 };
  const jwk = (await certs(team)).find((key) => key.kid === header.kid);
  if (!jwk) return { ok: false, status: 401 };
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    bytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  if (!valid) return { ok: false, status: 401 };
  return { ok: true, email };
}
