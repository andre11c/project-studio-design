import { authorize } from "./lib/access.js";
import { sameOriginMutation } from "./lib/guards.js";
import { absoluteMeta } from "./lib/shell.js";

function denial() {
  return new Response(`<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Вход — Project Studio Design</title>
  <link rel="stylesheet" href="/css/site.css">
</head>
<body>
  <main id="content" class="wrap page-hero">
    <p class="kicker">Администрирование</p>
    <h1>Вход через Cloudflare Access</h1>
    <p class="lede">Панель не принимает пароль на сайте. Её открывает Cloudflare Access только для разрешённого адреса.</p>
  </main>
</body>
</html>`, {
    status: 401,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" }
  });
}

function htmlResponse(body, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": status === 200 ? "public, max-age=300" : "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  const guarded = path === "/admin" || path.startsWith("/admin/") || path === "/api" || path.startsWith("/api/");
  if (guarded) {
    const auth = await authorize(request, env);
    if (!auth.ok) return denial();
    if (!sameOriginMutation(request)) {
      return Response.json({ error: "Запрос отклонён." }, { status: 403, headers: { "cache-control": "no-store" } });
    }
    context.data.admin = auth.email;
    return context.next();
  }

  const pagePath = path === "/" || path.endsWith("/");
  if (request.method === "GET" && pagePath && env.DB) {
    try {
      const cached = await env.DB.prepare("SELECT html FROM page_cache WHERE path = ?").bind(path).first();
      if (cached?.html) return htmlResponse(absoluteMeta(cached.html, url.origin));
    } catch {
      /* База ещё без таблиц: отдаём статическую страницу. */
    }
  }

  const response = await context.next();
  const type = response.headers.get("content-type") || "";
  if (request.method !== "GET" || !type.includes("text/html") || path.startsWith("/admin")) return response;
  const html = absoluteMeta(await response.text(), url.origin);
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(html, { status: response.status, headers });
}
