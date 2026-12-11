/**
 * Regression for Production CMS issue: POST /api/publications → 400.
 *
 * Historical context (code evidence, not a captured Production HAR):
 * Before 565e6ac, empty slug + Cyrillic title failed slug regex → HTTP 400.
 * This suite simulates the admin.js payload shape for create/edit/draft/publish
 * and asserts the current contract. It does NOT prove Production is fixed until Deploy.
 */
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".json")) {
      return { format: "module", source: `export default ${readFileSync(new URL(url), "utf8")}`, shortCircuit: true };
    }
    return nextLoad(url, context);
  }
});

const { publicationFrom, slugFromTitle, loadState, saveRecord } = await import("../functions/lib/content.js");
const { onRequest } = await import("../functions/api/[[path]].js");
const { resolveApiRoute } = await import("../functions/lib/api-route.js");
const { authorize, isPublicAuthApi } = await import("../functions/lib/access.js");

const failures = [];
function check(name, value) {
  if (!value) failures.push(name);
}

/** Exact CMS create payload shape from admin currentPublication() */
function cmsCreatePayload({ status = "draft", slug = "", sourceUrl = "" } = {}) {
  return {
    title: "Как создать свою нейросеть на домашнем компьютере",
    summary: "Разбор локального обучения модели на Python.",
    slug,
    category: "articles",
    date: "",
    author: "",
    sourceName: "vc.ru",
    sourceUrl,
    externalId: "",
    coverKey: "",
    status,
    blocks: [{ type: "paragraph", text: "Краткий текст публикации." }],
    coverNote: "https://ignored.example/cover.png"
  };
}

// --- Unit: most likely original 400 scenario ---
const emptySlugRu = publicationFrom(cmsCreatePayload({ status: "draft", slug: "" }), "reg-1");
check("regression: empty slug + russian title accepted", !emptySlugRu.error);
check("regression: transliterated slug", emptySlugRu.body.slug === slugFromTitle(cmsCreatePayload().title));
check("regression: draft status", emptySlugRu.status === "draft");

const publishPayload = publicationFrom(cmsCreatePayload({ status: "published", slug: "" }), "reg-2");
check("regression: publish with empty slug", !publishPayload.error && publishPayload.status === "published");

const whitespaceSource = publicationFrom(cmsCreatePayload({ sourceUrl: "   " }), "reg-3");
check("regression: whitespace sourceUrl treated empty", !whitespaceSource.error && whitespaceSource.body.sourceUrl === "");

const httpSource = publicationFrom(cmsCreatePayload({ sourceUrl: "http://vc.ru/x" }), "reg-4");
check("regression: http sourceUrl rejected", Boolean(httpSource.error));

const missingSummary = publicationFrom({ title: "T", summary: "", slug: "t", status: "draft" }, "reg-5");
check("regression: empty summary still 400-shape", missingSummary.error === "Нужны заголовок и описание.");

// --- Edit / position ---
const created = publicationFrom(cmsCreatePayload({ status: "published" }), "reg-edit");
const edited = publicationFrom({
  ...cmsCreatePayload({ status: "published", slug: created.body.slug }),
  title: "Обновлённый заголовок",
  position: created.position
}, "reg-edit");
check("regression: edit keeps position", !edited.error && edited.position === created.position);

const unpublish = publicationFrom({
  ...cmsCreatePayload({ status: "draft", slug: created.body.slug }),
  position: created.position
}, "reg-edit");
check("regression: unpublish to draft", !unpublish.error && unpublish.status === "draft");

// --- API handler path with mock auth + D1 ---
class Statement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.params = [];
  }
  bind(...params) {
    this.params = params;
    return this;
  }
  async first() {
    return this.#select()[0] || null;
  }
  async all() {
    return { results: this.#select() };
  }
  async run() {
    this.#mutate();
    return { success: true, meta: { changes: 1 } };
  }
  #select() {
    const sql = this.sql.replace(/\s+/g, " ").trim();
    if (sql.startsWith("SELECT id, kind, status, position, body FROM records")) {
      return [...this.db.records.values()];
    }
    if (sql.startsWith("SELECT path FROM page_cache")) {
      return [...this.db.pages.keys()].map((path) => ({ path }));
    }
    if (sql.includes("FROM sessions WHERE token_hash")) {
      return [{
        token_hash: this.params[0],
        admin_label: "Администратор",
        expires_at: new Date(Date.now() + 3600000).toISOString(),
        password_version: "1"
      }];
    }
    return [];
  }
  #mutate() {
    const sql = this.sql.replace(/\s+/g, " ").trim();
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
    if (sql.startsWith("INSERT INTO page_cache")) {
      this.db.pages.set(this.params[0], {
        path: this.params[0],
        html: this.params[1],
        updated_at: this.params[2]
      });
      return;
    }
    if (sql.startsWith("DELETE FROM page_cache WHERE path = ?")) {
      this.db.pages.delete(this.params[0]);
      return;
    }
    if (sql.startsWith("DELETE FROM sessions") || sql.startsWith("DELETE FROM login_attempts")) return;
    if (sql.startsWith("DELETE FROM comments")) return;
    if (sql.startsWith("DELETE FROM records")) {
      this.db.records.delete(this.params[0]);
      return;
    }
  }
}

function mockEnv() {
  const db = { records: new Map(), pages: new Map() };
  return {
    DB: {
      prepare(sql) {
        return new Statement(db, sql);
      }
    },
    ASSETS: {
      fetch: async () => new Response("<!doctype html><html><head><title>old</title><meta name=\"description\" content=\"old\"><meta property=\"og:title\" content=\"old\"><meta property=\"og:description\" content=\"old\"><link rel=\"canonical\" href=\"/\"></head><body><a class=\"brand\" href=\"/\">Mark</a><nav><a href=\"/\">Главная</a><a href=\"/publications/\">Публикации</a></nav><main id=\"content\">x</main></body></html>", {
        headers: { "content-type": "text/html" }
      })
    },
    ADMIN_PASSWORD_SALT: "AAAAAAAAAAAAAAAAAAAAAA==",
    ADMIN_PASSWORD_HASH: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
    ADMIN_PASSWORD_ITERATIONS: "100000",
    _db: db
  };
}

async function callPublications(env, { method, path, body, admin = true, paramsPath }) {
  const headers = {
    Origin: "https://example.test",
    "X-PSD-Request": "1",
    "content-type": "application/json"
  };
  if (admin) headers.Cookie = "__Host-psd_session=test-token";
  const request = new Request(`https://example.test${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const parts = path.replace(/^\/api\//, "").replace(/\/$/, "").split("/").filter(Boolean);
  const context = {
    request,
    env,
    // Allow tests to simulate broken/missing Cloudflare params.path (Production failure mode).
    params: { path: paramsPath === undefined ? parts : paramsPath },
    data: admin ? { admin: "Администратор" } : {}
  };
  return onRequest(context);
}

// --- Routing diagnosis (Production: "Операция не найдена.") ---
const routeOk = resolveApiRoute(new Request("https://x/api/publications"), { path: undefined });
check("route from URL when params missing", routeOk.resource === "publications" && !routeOk.id);
const routeSlash = resolveApiRoute(new Request("https://x/api/publications/"), { path: [] });
check("route trailing slash", routeSlash.resource === "publications" && !routeSlash.id);
const routeStringParam = resolveApiRoute(new Request("https://x/api/publications"), { path: "publications" });
check("route string param", routeStringParam.resource === "publications");
const routePreview = resolveApiRoute(new Request("https://x/api/publications/preview/preview"), {});
check("route preview parts", routePreview.resource === "publications" && routePreview.id === "preview" && routePreview.action === "preview");

const env = mockEnv();
const postRes = await callPublications(env, {
  method: "POST",
  path: "/api/publications",
  body: cmsCreatePayload({ status: "draft", slug: "" })
});
const postJson = await postRes.json();
check("api POST empty-slug russian → not 400", postRes.status === 200 && postJson.ok && postJson.id);
check("api POST stored in D1 mock", env._db.records.has(postJson.id));

const state = await loadState(env);
const stored = state.publications.find((item) => item.id === postJson.id);
check("api POST loadState slug transliterated", stored && stored.slug.startsWith("kak-sozdat"));

const putRes = await callPublications(env, {
  method: "PUT",
  path: `/api/publications/${postJson.id}`,
  body: {
    ...cmsCreatePayload({ status: "published", slug: stored.slug }),
    title: "Обновлённый материал",
    summary: stored.summary
  }
});
check("api PUT publish → 200", putRes.status === 200 && (await putRes.json()).ok);
const afterPut = await loadState(env);
const published = afterPut.publications.find((item) => item.id === postJson.id);
check("api PUT published + position preserved", published.status === "published" && published.position === stored.position);

const badRes = await callPublications(env, {
  method: "POST",
  path: "/api/publications",
  body: { title: "Only title", summary: "", slug: "only-title", status: "draft", blocks: [] }
});
const badJson = await badRes.json();
check("api POST missing summary → 400", badRes.status === 400 && /описание/i.test(badJson.error || ""));

const dup = await callPublications(env, {
  method: "POST",
  path: "/api/publications",
  body: cmsCreatePayload({ status: "draft", slug: published.slug })
});
check("api POST duplicate slug → 409", dup.status === 409);

// Production failure mode: empty/missing params.path must still create via URL.
const brokenParamsEnv = mockEnv();
const brokenParamsRes = await callPublications(brokenParamsEnv, {
  method: "POST",
  path: "/api/publications",
  body: cmsCreatePayload({ status: "draft", slug: "routing-fallback-test" }),
  paramsPath: undefined
});
const brokenParamsJson = await brokenParamsRes.json();
check(
  "api POST with missing params.path → create not unknown_operation",
  brokenParamsRes.status === 200 && brokenParamsJson.ok && brokenParamsJson.id
);

const emptyParamsRes = await callPublications(mockEnv(), {
  method: "POST",
  path: "/api/publications",
  body: cmsCreatePayload({ status: "draft", slug: "routing-empty-params" }),
  paramsPath: []
});
check("api POST with empty params.path → create", emptyParamsRes.status === 200 && (await emptyParamsRes.json()).ok);

const unknownRes = await callPublications(env, {
  method: "POST",
  path: "/api/publications/nope/extra",
  body: cmsCreatePayload({ status: "draft", slug: "nope-extra" })
});
const unknownJson = await unknownRes.json();
check(
  "unknown publication operation → 404 unknown_operation",
  unknownRes.status === 404
  && unknownJson.code === "unknown_operation"
  && unknownJson.error === "Операция не найдена."
  && unknownJson.resource === "publications"
  && unknownJson.method === "POST"
);

const noOpField = await callPublications(mockEnv(), {
  method: "POST",
  path: "/api/publications",
  body: cmsCreatePayload({ status: "published", slug: "no-operation-field" })
});
check(
  "create without operation field in JSON body → 200",
  noOpField.status === 200 && (await noOpField.json()).ok
);

// document known 400 catalog for operators (validation — distinct from unknown_operation)
const catalog = [
  publicationFrom({ title: "", summary: "s", slug: "x" }, "c1").error,
  publicationFrom({ title: "t", summary: "", slug: "x" }, "c2").error,
  publicationFrom({ title: "!!!", summary: "summary here", slug: "" }, "c3").error,
  publicationFrom({ title: "t", summary: "summary here", slug: "ok", sourceUrl: "ftp://x" }, "c4").error,
  publicationFrom({ title: "t", summary: "summary here", slug: "ok", category: "Статьи" }, "c5").error
];
check("400 catalog all defined", catalog.every(Boolean));

void authorize;
void isPublicAuthApi;
void saveRecord;

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("publications api checks ok");
console.log("note: proves engineering-branch contract; Production Verified only after Deploy + smoke");
