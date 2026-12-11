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

const {
  loadState,
  saveRecord,
  deleteRecord,
  publicationFrom,
  slugFromTitle
} = await import("../functions/lib/content.js");
const { plans, publicationsMain, articleMain } = await import("../functions/lib/html.js");
const { importPublication } = await import("../functions/lib/import.js");

const failures = [];
function check(name, value) {
  if (!value) failures.push(name);
}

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
    const rows = this.#select();
    return rows[0] || null;
  }

  async all() {
    return { results: this.#select() };
  }

  async run() {
    this.#mutate();
    return { success: true };
  }

  #select() {
    const sql = this.sql.replace(/\s+/g, " ").trim();
    if (sql.startsWith("SELECT id, kind, status, position, body FROM records")) {
      return [...this.db.records.values()];
    }
    if (sql.startsWith("SELECT path FROM page_cache")) {
      return [...this.db.pages.keys()].map((path) => ({ path }));
    }
    if (sql.startsWith("SELECT html FROM page_cache WHERE path = ?")) {
      const row = this.db.pages.get(this.params[0]);
      return row ? [row] : [];
    }
    throw new Error(`Unsupported select: ${sql}`);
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
    if (sql.startsWith("DELETE FROM records WHERE id = ?")) {
      this.db.records.delete(this.params[0]);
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
    throw new Error(`Unsupported mutate: ${sql}`);
  }
}

function createDb() {
  const db = { records: new Map(), pages: new Map() };
  return {
    db,
    prepare(sql) {
      return new Statement(db, sql);
    }
  };
}

const title = "Как создать свою нейросеть на домашнем компьютере: пишем и обучаем модель на Python";
const summary = "Разбор локального обучения модели на Python по материалу VC.ru.";
const sourceUrl = "https://vc.ru/ai/3302217-sozdanie-nevroseti-na-domashnem-kompyutere";
const slug = slugFromTitle(title);

const handle = createDb();
const env = { DB: handle };

const created = publicationFrom({
  title,
  summary,
  sourceUrl,
  sourceName: "vc.ru",
  status: "published",
  category: "education",
  blocks: [
    { type: "paragraph", text: "Краткий пересказ подхода к обучению модели дома." },
    { type: "link", href: sourceUrl, label: "Оригинал на VC.ru" }
  ]
}, "pub-neural-1");
check("create publication valid", !created.error);
check("create slug from title", created.body.slug === slug);
await saveRecord(env, created);

let state = await loadState(env);
const listed = state.publications.find((item) => item.id === "pub-neural-1");
check("loadState contains publication", Boolean(listed));
check("publication published in state", listed.status === "published");
check("publication source kept", listed.sourceUrl === sourceUrl);

const listHtml = publicationsMain(state);
check("list contains title", listHtml.includes(title));
check("list contains detail link", listHtml.includes(`/publications/${slug}/`));
check("list has search control", listHtml.includes("data-pub-search"));
check("list omits draft-only empty copy", !listHtml.includes("Опубликованных материалов пока нет."));

const { homeMain } = await import("../functions/lib/html.js");
const homeHtml = homeMain(state);
check("home shows latest publication", homeHtml.includes(title) && homeHtml.includes(`/publications/${slug}/`));
check("home keeps publications section link", homeHtml.includes("/publications/"));

const articleHtml = articleMain(state, listed);
check("article title rendered", articleHtml.includes(`<h1>${title}</h1>`) || articleHtml.includes(title));
check("article source link", articleHtml.includes(sourceUrl) && articleHtml.includes("noopener"));

const planned = plans(state);
const articlePlan = planned.find((item) => item.path === `/publications/${slug}/`);
const listPlan = planned.find((item) => item.path === "/publications/");
check("plans include article path", Boolean(articlePlan));
check("plans include publications index", Boolean(listPlan));
check("article plan uses article main", articlePlan.main.includes(title));

const edited = publicationFrom({
  ...listed,
  title: "Обновлённый заголовок о нейросети",
  summary: listed.summary,
  position: listed.position,
  status: "published"
}, "pub-neural-1");
check("edit keeps position", !edited.error && edited.position === listed.position);
await saveRecord(env, edited);
state = await loadState(env);
const afterEdit = state.publications.find((item) => item.id === "pub-neural-1");
check("edit persisted title", afterEdit.title === "Обновлённый заголовок о нейросети");
check("edit preserved position", afterEdit.position === listed.position);

const draft = publicationFrom({
  title: "Черновик",
  summary: "Не для публичного списка.",
  slug: "chernovik-test",
  status: "draft"
}, "pub-draft-1");
await saveRecord(env, draft);
state = await loadState(env);
check("draft not in public list html", !publicationsMain(state).includes("Черновик"));
check("draft not in public plans", !plans(state).some((item) => item.path === "/publications/chernovik-test/"));

handle.db.records.set("broken-1", {
  id: "broken-1",
  kind: "publication",
  status: "published",
  position: 1,
  updated_at: new Date().toISOString(),
  body: "{not-json"
});
state = await loadState(env);
check("corrupt record skipped", !state.publications.some((item) => item.id === "broken-1"));
check("valid records survive corrupt neighbor", state.publications.some((item) => item.id === "pub-neural-1"));

await deleteRecord(env, "pub-draft-1");
state = await loadState(env);
check("delete removes draft", !state.publications.some((item) => item.id === "pub-draft-1"));

const badUrl = await importPublication("http://vc.ru/example");
check("import rejects http", Boolean(badUrl.error));

const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response("<html><head></head><body>no meta</body></html>", {
  status: 200,
  headers: { "content-type": "text/html" }
});
const emptyMeta = await importPublication("https://vc.ru/ai/example");
check("import empty og fails", Boolean(emptyMeta.error) && /метаданные/i.test(emptyMeta.error));

globalThis.fetch = async () => new Response(`<!doctype html><html><head>
<meta property="og:title" content="Как создать свою нейросеть на домашнем компьютере">
<meta property="og:description" content="Пишем и обучаем модель на Python">
<meta property="og:image" content="https://vc.ru/cover.png">
<meta property="article:published_time" content="2024-05-01T12:00:00+03:00">
</head><body></body></html>`, { status: 200, headers: { "content-type": "text/html" } });
const mockedImport = await importPublication(sourceUrl);
check("import mock title", mockedImport.title.includes("нейросеть"));
check("import mock summary", mockedImport.summary.includes("Python"));
check("import mock slug", mockedImport.suggestedSlug.includes("neiroset"));
check("import mock adapter", mockedImport.adapter === "vc.ru");
check("import mock source", mockedImport.sourceUrl === sourceUrl);

globalThis.fetch = async () => new Response("offline", { status: 503 });
const offline = await importPublication(sourceUrl);
check("import network error", Boolean(offline.error));
globalThis.fetch = originalFetch;

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("publication checks ok");
