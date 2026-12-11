import { authorize, isPublicAdminAsset, isPublicAuthApi, normalizePath } from "./lib/access.js";
import { sameOriginMutation } from "./lib/guards.js";
import { absoluteMeta } from "./lib/shell.js";

function denial(status = 401) {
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
    <h1>Нужна авторизация</h1>
    <p class="lede">Откройте <a href="/admin/">/admin/</a>, чтобы войти. Пароль проверяется только на сервере.</p>
  </main>
</body>
</html>`, {
    status,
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
  const path = normalizePath(url.pathname);
  const method = request.method.toUpperCase();
  const guarded = path === "/admin" || path.startsWith("/admin/") || path === "/api" || path.startsWith("/api/");

  if (guarded) {
    const publicAdmin = method === "GET" && isPublicAdminAsset(path);
    const publicAuth = isPublicAuthApi(path, method);

    if (!sameOriginMutation(request)) {
      return Response.json({ error: "Запрос отклонён." }, { status: 403, headers: { "cache-control": "no-store" } });
    }

    if (!publicAdmin && !publicAuth) {
      const auth = await authorize(request, env);
      if (!auth.ok) {
        if (path.startsWith("/api")) {
          return Response.json({ error: "Нужна авторизация." }, { status: 401, headers: { "cache-control": "no-store" } });
        }
        return denial(auth.status || 401);
      }
      context.data.admin = auth.email;
    } else if (publicAuth) {
      // Optional session: admin cookies unlock moderation/stats on shared public routes.
      const auth = await authorize(request, env);
      if (auth.ok) context.data.admin = auth.email;
    }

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
  if (response.status === 404 && method === "GET" && !path.startsWith("/api") && !path.startsWith("/admin") && !path.startsWith("/media/") && !/\.[a-z0-9]+$/i.test(path)) {
    try {
      const missing = env.ASSETS ? await env.ASSETS.fetch(new URL("/404.html", request.url)) : null;
      if (missing?.ok) {
        const html = absoluteMeta(await missing.text(), url.origin);
        return new Response(html, {
          status: 404,
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
            "x-robots-tag": "noindex"
          }
        });
      }
    } catch {
      /* Оставляем ответ платформы, если файл 404 недоступен. */
    }
  }
  const type = response.headers.get("content-type") || "";
  if (request.method !== "GET" || !type.includes("text/html") || path.startsWith("/admin")) return response;
  const html = absoluteMeta(await response.text(), url.origin);
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(html, { status: response.status, headers });
}
