/**
 * Local Wrangler pages dev smoke (http://127.0.0.1:8788 by default).
 * Uses test password from local .dev.vars generation — never Production.
 */
const base = process.env.PSD_RUNTIME_BASE || "http://127.0.0.1:8788";
const password = process.env.PSD_RUNTIME_PASSWORD || "local-runtime-test-password";
const failures = [];
const results = [];

function check(name, ok, detail = "") {
  results.push({ name, ok: Boolean(ok), detail });
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
}

async function req(path, { method = "GET", body, cookie, headers = {} } = {}) {
  const init = {
    method,
    headers: {
      Origin: base,
      ...(method !== "GET" && method !== "HEAD" ? { "X-PSD-Request": "1" } : {}),
      ...headers
    },
    redirect: "manual"
  };
  if (cookie) init.headers.Cookie = cookie;
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await fetch(`${base}${path}`, init);
  const type = response.headers.get("content-type") || "";
  const text = await response.text();
  let json = null;
  if (type.includes("application/json")) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { response, text, json, setCookie: response.headers.getSetCookie?.() || [] };
}

const home = await req("/");
check("GET public home", home.response.status === 200 && /html/i.test(home.response.headers.get("content-type") || ""));

const login = await req("/api/login", { method: "POST", body: { password } });
const cookieHeader = (login.setCookie || [])
  .map((line) => String(line).split(";")[0])
  .filter((part) => part.startsWith("__Host-psd_session="))
  .join("; ");
check("POST login", login.response.status === 200 && Boolean(cookieHeader), JSON.stringify(login.json));

const session = await req("/api/session", { cookie: cookieHeader });
check("GET session", session.response.status === 200 && Boolean(session.json?.email), JSON.stringify(session.json));

const content = await req("/api/content", { cookie: cookieHeader });
check("GET content", content.response.status === 200 && Array.isArray(content.json?.publications), `keys=${Object.keys(content.json || {}).join(",")}`);

const create = await req("/api/publications", {
  method: "POST",
  cookie: cookieHeader,
  body: {
    title: "Локальный runtime тест нейросети",
    summary: "Проверка Wrangler pages dev маршрутизации публикаций.",
    slug: "",
    category: "articles",
    status: "draft",
    blocks: [{ type: "paragraph", text: "Тестовый абзац." }]
  }
});
check(
  "POST publications create routed",
  create.response.status === 200 && create.json?.ok && create.json?.id && create.json?.code !== "unknown_operation",
  `status=${create.response.status} body=${JSON.stringify(create.json)}`
);
check(
  "POST publications not unknown_operation",
  create.json?.error !== "Операция не найдена." && create.json?.code !== "unknown_operation",
  JSON.stringify(create.json)
);

const pubId = create.json?.id;
const publish = pubId
  ? await req(`/api/publications/${pubId}`, {
    method: "PUT",
    cookie: cookieHeader,
    body: {
      title: "Локальный runtime тест нейросети",
      summary: "Проверка Wrangler pages dev маршрутизации публикаций.",
      slug: "lokalnyi-runtime-test-neiroseti",
      category: "articles",
      status: "published",
      blocks: [{ type: "paragraph", text: "Тестовый абзац." }]
    }
  })
  : { response: { status: 0 }, json: { error: "no id" } };
check("PUT publish draft", publish.response.status === 200 && publish.json?.ok, JSON.stringify(publish.json));

const views = await req("/api/views", {
  method: "POST",
  headers: { "user-agent": "Mozilla/5.0 RuntimeSmoke" },
  body: { path: "/about/" }
});
check("POST views", views.response.status === 200 && views.json?.ok === true, JSON.stringify(views.json));

const stats = await req("/api/stats?days=7", { cookie: cookieHeader });
check("GET stats auth", stats.response.status === 200 && stats.json?.metric === "site_views", JSON.stringify(stats.json));

const comment = pubId
  ? await req("/api/comments", {
    method: "POST",
    headers: { "user-agent": "Mozilla/5.0 RuntimeSmoke", "CF-Connecting-IP": "203.0.113.50" },
    body: {
      publicationId: pubId,
      authorName: "Runtime",
      body: "Локальный комментарий для smoke.",
      website: ""
    }
  })
  : { response: { status: 0 }, json: { error: "no id" } };
check("POST comment pending", comment.response.status === 201 && comment.json?.comment?.status === "pending", JSON.stringify(comment.json));

const publicComments = pubId
  ? await req(`/api/comments?publicationId=${encodeURIComponent(pubId)}`)
  : { response: { status: 0 }, json: { comments: ["fail"] } };
check(
  "GET public comments hide pending",
  publicComments.response.status === 200 && Array.isArray(publicComments.json?.comments) && publicComments.json.comments.length === 0,
  JSON.stringify(publicComments.json)
);

const unknown = await req("/api/publications/nope/extra", {
  method: "POST",
  cookie: cookieHeader,
  body: { title: "x", summary: "yyyy", slug: "x", status: "draft", blocks: [] }
});
check(
  "unknown route structured",
  unknown.response.status === 404 && unknown.json?.code === "unknown_operation",
  JSON.stringify(unknown.json)
);

if (pubId) {
  await req(`/api/publications/${pubId}`, { method: "DELETE", cookie: cookieHeader });
}

console.log(JSON.stringify({ base, results }, null, 2));
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("wrangler runtime smoke ok");
