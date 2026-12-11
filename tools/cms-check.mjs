import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { isPrivateHostname, publicHttpsUrl, sanitizeBlocks, sameOriginMutation } from "../functions/lib/guards.js";
import { absoluteMeta, applyShell } from "../functions/lib/shell.js";

// Wrangler 3.114 accepts a plain JSON import. Node loads the same files through this hook.
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".json")) {
      return { format: "module", source: `export default ${readFileSync(new URL(url), "utf8")}`, shortCircuit: true };
    }
    return nextLoad(url, context);
  }
});

const { baseline, publicationFrom, slugFromTitle } = await import("../functions/lib/content.js");
const { importFromUrl, listSources, parseTelegramUrl, parseVkUrl, detectSource } = await import("../functions/lib/sources.js");

const failures = [];
function check(name, value) {
  if (!value) failures.push(name);
}

check("localhost blocked", isPrivateHostname("localhost"));
check("private ip blocked", isPrivateHostname("127.0.0.1") && isPrivateHostname("10.0.0.4") && isPrivateHostname("169.254.1.1"));
check("public host allowed", publicHttpsUrl("https://vc.ru/example")?.hostname === "vc.ru");
check("http rejected", publicHttpsUrl("http://vc.ru/example") === null);
check("blocks escaped", sanitizeBlocks([{ type: "paragraph", text: "<script>" }])[0].text === "<script>");
check("bad link dropped", sanitizeBlocks([{ type: "link", href: "javascript:alert(1)", label: "x" }]).length === 0);

const shell = `<a class="brand" href="/">Mark</a><nav><a href="/">Главная</a></nav><main id="content">old</main>`;
const applied = applyShell(shell, { path: "/", current: "/", title: "T", description: "D", main: "<h1>Новое</h1>" });
check("brand not current", !applied.includes('class="brand" href="/" aria-current'));
check("home nav current", applied.includes('<a href="/" aria-current="page">Главная</a>'));
check("main replaced", applied.includes("<h1>Новое</h1>"));
const money = applyShell(shell, { path: "/", current: "/", title: "T", description: "D", main: "<p>$100</p>" });
check("dollar in main", money.includes("<p>$100</p>"));
const dollar = applyShell('<title>old</title><meta name="description" content="old"><meta property="og:title" content="old"><meta property="og:description" content="old"><link rel="canonical" href="/"><main id="content">x</main>', { path: "/", current: "/missing", title: "Цена $100", description: "Сумма $50", main: "m" });
check("dollar title", dollar.includes("<title>Цена $100</title>"));
check("dollar description", dollar.includes("Сумма $50"));

const meta = absoluteMeta('<link rel="canonical" href="/about/"><meta property="og:image" content="/assets/og.png"><meta name="twitter:image" content="/assets/og.png"><meta property="og:site_name" content="Project Studio Design">', "https://example.test");
check("absolute canonical", meta.includes("https://example.test/about/"));
check("absolute image", meta.includes("https://example.test/assets/og.png"));
check("og url", meta.includes('property="og:url" content="https://example.test/about/"'));

const state = baseline();
check("teny status", state.products.find((item) => item.id === "teny").status.includes("локальный выпуск"));
check("nine platforms", state.platforms.length === 9);
check("six directions", state.directions.length === 6);

const slug = slugFromTitle("Как создать свою нейросеть на домашнем компьютере: пишем и обучаем модель на Python");
check("slug from russian title", /^[a-z0-9-]{2,80}$/.test(slug) && slug.includes("neiroset") && slug.startsWith("kak-sozdat"));
const created = publicationFrom({
  title: "Как создать свою нейросеть на домашнем компьютере: пишем и обучаем модель на Python",
  summary: "Разбор локального обучения модели на Python по материалу VC.ru.",
  sourceUrl: "https://vc.ru/ai/3302217-sozdanie-nevroseti-na-domashnem-kompyutere",
  status: "published",
  blocks: [{ type: "paragraph", text: "Тестовый абзац." }]
}, "pub-1");
check("publication from title slug", !created.error && created.body.slug === slug && created.body.sourceUrl.includes("vc.ru"));
const edited = publicationFrom({
  ...created.body,
  status: created.status,
  position: 42,
  title: "Обновлённый заголовок",
  summary: created.body.summary
}, "pub-1");
check("publication edit keeps position", !edited.error && edited.position === 42 && edited.body.title === "Обновлённый заголовок");
check("publication rejects bad category", publicationFrom({
  title: "T",
  summary: "S",
  slug: "ok-slug",
  category: "bad category!"
}, "pub-2").error);

const sources = listSources();
check("sources catalog", sources.some((item) => item.id === "vc.ru" && item.status === "live" && item.readiness === "live") && sources.some((item) => item.id === "telegram" && item.readiness === "partial"));
check("telegram parse", !parseTelegramUrl(new URL("https://t.me/examplechannel/1")).error);
check("vk parse", !parseVkUrl(new URL("https://vk.com/wall-1_1")).error);
check("detect source open-graph", detectSource(new URL("https://example.com/a")) === "open-graph");
const telegramImport = await importFromUrl("https://t.me/examplechannel/1");
check("telegram needs manual", telegramImport.needs_manual === true && !telegramImport.error && telegramImport.source === "telegram" && telegramImport.externalId === "tg:@examplechannel:1");
const vkImport = await importFromUrl("https://vk.com/wall-1_1");
check("vk needs manual", vkImport.needs_manual === true && !vkImport.error && vkImport.source === "vk" && vkImport.externalId === "vk:-1_1");
const pubWithExternal = publicationFrom({
  title: "Источник",
  summary: "Описание публикации из источника.",
  slug: "istochnik-test",
  sourceUrl: "https://t.me/examplechannel/1",
  externalId: "tg:@examplechannel:1",
  status: "draft",
  blocks: []
}, "pub-ext");
check("publication keeps externalId", !pubWithExternal.error && pubWithExternal.body.externalId === "tg:@examplechannel:1");

const request = new Request("https://example.test/api/pages/home", { method: "POST", headers: { Origin: "https://evil.test", "X-PSD-Request": "1" } });
check("csrf rejected", sameOriginMutation(request) === false);
const same = new Request("https://example.test/api/pages/home", { method: "POST", headers: { Origin: "https://example.test", "X-PSD-Request": "1" } });
check("same origin allowed", sameOriginMutation(same) === true);

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("cms checks ok");
