/**
 * Resolve /api/* route segments for Pages Functions.
 *
 * Cloudflare `functions/api/[[path]].js` should pass `params.path` as a string[].
 * Production failures with "Операция не найдена." on POST /api/publications indicate
 * the create branch was not matched — often because `params.path` was empty/unexpected.
 * The request URL is therefore the authoritative source when the path is under /api/.
 */
export function resolveApiRoute(request, params = {}) {
  const url = new URL(request.url);
  let pathname = url.pathname || "/";
  if (pathname.length > 1 && pathname.endsWith("/")) pathname = pathname.slice(0, -1);

  let parts = [];
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    parts = pathname === "/api" ? [] : pathname.slice("/api/".length).split("/").filter(Boolean);
  } else {
    parts = normalizeParamPath(params.path);
  }

  // If URL was not under /api (tests/odd proxies), still allow params fallback.
  if (!parts.length) parts = normalizeParamPath(params.path);

  const [resource = "", id = "", action = "", ...rest] = parts;
  return { pathname, parts, resource, id, action, rest };
}

function normalizeParamPath(raw) {
  if (Array.isArray(raw)) return raw.map(String).map((part) => part.trim()).filter(Boolean);
  if (typeof raw === "string" && raw.trim()) {
    return raw.split("/").map((part) => part.trim()).filter(Boolean);
  }
  return [];
}
