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

const { baseline } = await import("../functions/lib/content.js");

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

const request = new Request("https://example.test/api/pages/home", { method: "POST", headers: { Origin: "https://evil.test", "X-PSD-Request": "1" } });
check("csrf rejected", sameOriginMutation(request) === false);
const same = new Request("https://example.test/api/pages/home", { method: "POST", headers: { Origin: "https://example.test", "X-PSD-Request": "1" } });
check("same origin allowed", sameOriginMutation(same) === true);

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("cms checks ok");
