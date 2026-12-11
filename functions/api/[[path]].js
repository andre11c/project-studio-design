import {
  cleanLink,
  coreCategoryIds,
  coreDirectionSlugs,
  corePlatformIds,
  coreProductIds,
  deleteRecord,
  loadState,
  publicationFrom,
  rebuild,
  saveRecord
} from "../lib/content.js";
import { articleMain } from "../lib/html.js";
import { applyShell } from "../lib/shell.js";
import { SYSTEM_PAGES } from "../lib/defaults.js";
import { login, logout } from "../lib/access.js";
import { importFromUrl, listSources } from "../lib/sources.js";
import { createComment, deleteComment, deleteCommentsForPublication, listComments, moderateComment } from "../lib/comments.js";
import { getSiteViewStats, recordSiteView } from "../lib/views.js";
import { readJsonLimited } from "../lib/guards.js";
import { resolveApiRoute } from "../lib/api-route.js";
import { handleStudioHash } from "../lib/studio-hash.js";

function json(body, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

function database(env) {
  if (!env.DB) return json({ error: "База D1 ещё не подключена. Публичные страницы при этом не меняются." }, 503);
  return null;
}

function text(value, max) {
  return String(value ?? "").trim().slice(0, max);
}

export async function onRequest(context) {
  const { request, env } = context;
  const route = resolveApiRoute(request, context.params || {});
  const { resource, id, action, pathname } = route;
  const method = request.method.toUpperCase();

  if (method === "POST" && resource === "login") return login(request, env);
  if (method === "POST" && resource === "logout") return logout(request, env);

  if (method === "GET" && resource === "session") return json({ email: context.data.admin });
  if (method === "GET" && resource === "content") return json(await loadState(env));

  if (method === "GET" && resource === "sources") return json({ sources: listSources(env) });

  if (method === "POST" && resource === "import") {
    const parsedBody = await readJsonLimited(request, 16384);
    if (parsedBody.error) return json({ error: parsedBody.error }, parsedBody.status || 400);
    const body = parsedBody.value;
    const result = await importFromUrl(body?.url, env);
    if (result.error) return json(result, 400);
    if (env.DB && (result.sourceUrl || result.externalId)) {
      try {
        const state = await loadState(env);
        const duplicate = state.publications.find((item) =>
          (result.sourceUrl && item.sourceUrl === result.sourceUrl)
          || (result.externalId && item.externalId === result.externalId)
        );
        if (duplicate) {
          result.duplicate = {
            id: duplicate.id,
            slug: duplicate.slug,
            title: duplicate.title,
            status: duplicate.status
          };
        }
      } catch {
        /* duplicate hint is optional */
      }
    }
    return json(result);
  }

  if (resource === "studio-hash" && (method === "GET" || method === "POST")) {
    return handleStudioHash(request, env, id);
  }

  if (method === "POST" && resource === "views") {
    const parsedBody = await readJsonLimited(request, 4096);
    if (parsedBody.error) return json({ error: parsedBody.error }, parsedBody.status || 400);
    const body = parsedBody.value;
    const result = await recordSiteView(request, env, body?.path || "");
    if (!result.ok) return json({ error: result.error }, result.status || 400);
    return json({ ok: true, counted: result.counted, reason: result.reason || null });
  }

  if (method === "GET" && resource === "comments") {
    const url = new URL(request.url);
    const publicationId = url.searchParams.get("publicationId") || url.searchParams.get("publication_id") || "";
    const status = url.searchParams.get("status") || "approved";
    // Unauthenticated callers only see approved comments for one publication.
    if (!context.data.admin) {
      if (!publicationId) return json({ error: "Нужен publicationId." }, 400);
      const result = await listComments(env, { publicationId, status: "approved" });
      if (result.error) return json({ error: result.error }, result.status || 503);
      return json(result);
    }
    const result = await listComments(env, {
      publicationId: publicationId || undefined,
      status: status === "pending" || status === "approved" || status === "all" ? status : "approved"
    });
    if (result.error) return json({ error: result.error }, result.status || 503);
    return json(result);
  }

  if (method === "POST" && resource === "comments" && !id) {
    const parsedBody = await readJsonLimited(request, 8192);
    if (parsedBody.error) return json({ error: parsedBody.error }, parsedBody.status || 400);
    const result = await createComment(request, env, parsedBody.value);
    if (!result.ok) return json({ error: result.error }, result.status || 400);
    return json({ ok: true, comment: result.comment, message: result.message }, result.status || 201);
  }

  const missing = database(env);
  if (missing) return missing;
  const state = await loadState(env);

  if (method === "GET" && resource === "stats") {
    const url = new URL(request.url);
    const result = await getSiteViewStats(env, {
      path: url.searchParams.get("path") || "",
      days: Number(url.searchParams.get("days") || 30)
    });
    if (result.error) return json({ error: result.error }, result.status || 503);
    return json(result);
  }

  if (method === "POST" && resource === "comments" && id && action === "status") {
    const parsedBody = await readJsonLimited(request, 4096);
    if (parsedBody.error) return json({ error: parsedBody.error }, parsedBody.status || 400);
    const result = await moderateComment(env, id, parsedBody.value?.status);
    if (!result.ok) return json({ error: result.error }, result.status || 400);
    return json(result);
  }

  if (method === "DELETE" && resource === "comments" && id) {
    const result = await deleteComment(env, id);
    if (!result.ok) return json({ error: result.error }, result.status || 400);
    return json(result);
  }

  if (method === "PUT" && resource === "pages" && SYSTEM_PAGES.includes(id)) {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body) || JSON.stringify(body).length > 50000) return json({ error: "Нет данных." }, 400);
    await saveRecord(env, { id, kind: "page", status: "published", position: 0, body });
    await rebuild(env, request);
    return json({ ok: true });
  }

  if (method === "PUT" && resource === "directions" && id) {
    const body = await request.json().catch(() => null);
    const current = state.directions.find((item) => item.slug === id);
    if (!current || !body) return json({ error: "Направление не найдено." }, 404);
    await saveRecord(env, {
      id,
      kind: "direction",
      status: body.status === "hidden" ? "hidden" : "published",
      position: current.position,
      body: {
        slug: id,
        title: text(body.title, 160),
        summary: text(body.summary, 500),
        tasks: text(body.tasks, 2000),
        approach: text(body.approach, 2000)
      }
    });
    await rebuild(env, request);
    return json({ ok: true });
  }

  if (method === "PUT" && resource === "products" && id) {
    const body = await request.json().catch(() => null);
    const current = state.products.find((item) => item.id === id);
    if (!current || !body) return json({ error: "Продукт не найден." }, 404);
    const href = cleanLink(body.href);
    if (body.href && href === null) return json({ error: "Ссылка продукта должна быть публичным HTTPS-адресом или пустой." }, 400);
    await saveRecord(env, {
      id,
      kind: "product",
      status: body.status === "hidden" ? "hidden" : "published",
      position: current.position,
      body: {
        name: text(body.name, 160),
        category: text(body.category, 160),
        status: text(body.statusText || current.status, 160),
        summary: text(body.summary, 2000),
        href: href || "",
        linkLabel: href ? text(body.linkLabel || "Репозиторий", 80) : ""
      }
    });
    await rebuild(env, request);
    return json({ ok: true });
  }

  if (method === "PUT" && resource === "platforms" && id) {
    const body = await request.json().catch(() => null);
    const current = state.platforms.find((item) => item.id === id);
    if (!current || !body) return json({ error: "Площадка не найдена." }, 404);
    const href = cleanLink(body.href);
    if (!href) return json({ error: "Нужна публичная HTTPS-ссылка." }, 400);
    await saveRecord(env, {
      id,
      kind: "platform",
      status: body.status === "hidden" ? "hidden" : "published",
      position: current.position,
      body: { name: text(body.name, 80), href }
    });
    await rebuild(env, request);
    return json({ ok: true });
  }

  if (method === "POST" && resource === "platforms") {
    const body = await request.json().catch(() => null);
    const href = cleanLink(body?.href);
    const name = text(body?.name, 80);
    if (!name || !href) return json({ error: "Нужны название и публичная HTTPS-ссылка." }, 400);
    const id = crypto.randomUUID();
    await saveRecord(env, { id, kind: "platform", status: "published", position: state.platforms.length, body: { name, href } });
    await rebuild(env, request);
    return json({ ok: true, id });
  }

  if (method === "DELETE" && resource === "platforms" && id) {
    if (corePlatformIds.has(id)) return json({ error: "Основную площадку нельзя удалить. Её можно скрыть." }, 403);
    await deleteRecord(env, id);
    await rebuild(env, request);
    return json({ ok: true });
  }

  if (method === "POST" && resource === "categories") {
    const body = await request.json().catch(() => null);
    const categoryId = text(body?.id, 40).toLowerCase();
    const title = text(body?.title, 80);
    if (!/^[a-z0-9-]{2,40}$/.test(categoryId)) return json({ error: "Идентификатор категории: латиница и дефис." }, 400);
    if (!title) return json({ error: "Нужно название категории." }, 400);
    const existing = state.categories.find((item) => item.id === categoryId);
    await saveRecord(env, {
      id: categoryId,
      kind: "category",
      status: "published",
      position: existing ? existing.position : state.categories.length,
      body: { title, text: text(body?.text, 400) }
    });
    await rebuild(env, request);
    return json({ ok: true });
  }

  if (method === "DELETE" && resource === "categories" && id) {
    if (coreCategoryIds.has(id)) return json({ error: "Основную категорию нельзя удалить." }, 403);
    if (state.publications.some((item) => item.category === id)) return json({ error: "Категория используется в публикации." }, 409);
    await deleteRecord(env, id);
    await rebuild(env, request);
    return json({ ok: true });
  }

  if (method === "POST" && resource === "publications" && !id) {
    const parsedBody = await readJsonLimited(request, 100000);
    if (parsedBody.error) return json({ error: parsedBody.error }, parsedBody.status || 400);
    const record = publicationFrom(parsedBody.value || {}, crypto.randomUUID());
    if (record.error) return json({ error: record.error }, 400);
    if (state.publications.some((item) => item.slug === record.body.slug)) return json({ error: "Такой адрес публикации уже есть." }, 409);
    await saveRecord(env, record);
    await rebuild(env, request);
    return json({ ok: true, id: record.id });
  }

  if (method === "PUT" && resource === "publications" && id && !action) {
    const parsedBody = await readJsonLimited(request, 100000);
    if (parsedBody.error) return json({ error: parsedBody.error }, parsedBody.status || 400);
    const current = state.publications.find((item) => item.id === id);
    if (!current) return json({ error: "Публикация не найдена." }, 404);
    const record = publicationFrom({
      ...parsedBody.value,
      // Preserve order unless the client explicitly sends a finite position.
      position: parsedBody.value && Object.prototype.hasOwnProperty.call(parsedBody.value, "position")
        && parsedBody.value.position !== ""
        && parsedBody.value.position !== null
        && parsedBody.value.position !== undefined
        ? parsedBody.value.position
        : current.position
    }, id);
    if (record.error) return json({ error: record.error }, 400);
    if (state.publications.some((item) => item.slug === record.body.slug && item.id !== id)) return json({ error: "Такой адрес публикации уже есть." }, 409);
    await saveRecord(env, record);
    await rebuild(env, request);
    return json({ ok: true });
  }

  if (method === "POST" && resource === "publications" && id && action === "preview") {
    const parsedBody = await readJsonLimited(request, 100000);
    if (parsedBody.error) return json({ error: parsedBody.error }, parsedBody.status || 400);
    const body = parsedBody.value;
    const record = publicationFrom({ ...body, status: "draft" }, id || "preview");
    if (record.error) return json({ error: record.error }, 400);
    const previewState = { ...state, publications: state.publications };
    const shellResponse = await env.ASSETS.fetch(new URL("/publications/", request.url));
    const html = applyShell(await shellResponse.text(), {
      path: `/publications/${record.body.slug}/`,
      shell: "/publications/",
      title: `${record.body.title} — предпросмотр`,
      description: record.body.summary,
      // Preview must not expose live comment posting for draft/fake ids.
      main: articleMain(previewState, { ...record.body, id: "" }),
      current: "/publications/",
      ogType: "article",
      ogImage: record.body.coverKey ? `/media/${record.body.coverKey}` : "",
      ogImageAlt: record.body.title
    }).replace("</head>", '<meta name="robots" content="noindex"></head>');
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
  }

  if (method === "DELETE" && resource === "publications" && id) {
    await deleteCommentsForPublication(env, id);
    await deleteRecord(env, id);
    await rebuild(env, request);
    return json({ ok: true });
  }

  if (method === "POST" && resource === "media") {
    if (!env.MEDIA) return json({ error: "Хранилище R2 ещё не подключено." }, 503);
    const form = await request.formData();
    const file = form.get("file");
    if (!file || typeof file.arrayBuffer !== "function") return json({ error: "Файл не получен." }, 400);
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return json({ error: "Нужен PNG, JPEG или WebP." }, 400);
    if (file.size > 5 * 1024 * 1024) return json({ error: "Файл больше 5 МБ." }, 400);
    const mediaId = crypto.randomUUID();
    await env.MEDIA.put(mediaId, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
    await env.DB.prepare("INSERT INTO media (id, content_type, bytes, created_at) VALUES (?, ?, ?, ?)").bind(mediaId, file.type, file.size, new Date().toISOString()).run();
    return json({ ok: true, id: mediaId, url: `/media/${mediaId}` });
  }

  if (method === "DELETE" && resource === "directions" && coreDirectionSlugs.has(id)) {
    return json({ error: "Основное направление нельзя удалить. Его можно скрыть." }, 403);
  }
  if (method === "DELETE" && resource === "products" && coreProductIds.has(id)) {
    return json({ error: "Основной продукт нельзя удалить. Его можно скрыть." }, 403);
  }

  // Catch-all: request reached the API function but no method/resource/id/action branch matched.
  // Not a publicationFrom validation error (those return specific Russian messages with HTTP 400).
  return json({
    error: "Операция не найдена.",
    code: "unknown_operation",
    method,
    path: pathname,
    resource: resource || null,
    id: id || null,
    action: action || null
  }, 404);
}
