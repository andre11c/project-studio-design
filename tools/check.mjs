import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    if (["node_modules", "assets", "css", "js", "content", "tools"].includes(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, acc);
    else if (name.endsWith(".html")) acc.push(path);
  }
  return acc;
}

const files = walk(".");
const paths = new Set(files.map((file) => {
  const rel = file.replaceAll("\\", "/").replace(/^\.\//, "");
  if (rel === "index.html") return "/";
  if (rel === "404.html") return "/404.html";
  return `/${rel.replace(/index\.html$/, "")}`;
}));

const errors = [];
for (const file of files) {
  const html = readFileSync(file, "utf8");
  if (!html.includes('<html lang="ru">')) errors.push(`${file} lang`);
  if (!/<title>[^<]+<\/title>/.test(html)) errors.push(`${file} title`);
  const noindex = html.includes('name="robots" content="noindex"');
  if (!html.includes('name="description"') && !noindex) errors.push(`${file} desc`);
  if (!html.includes('rel="canonical"') && !noindex) errors.push(`${file} canonical`);
  if (!html.includes('property="og:title"') && !noindex) errors.push(`${file} og`);
  const h1 = html.match(/<h1>/g);
  if (!h1 || h1.length !== 1) errors.push(`${file} h1 ${h1 && h1.length}`);
  if (html.includes("example.com") || html.includes("localhost")) errors.push(`${file} fake url`);
  const hrefs = [...html.matchAll(/href="(\/[^"]*)"/g)].map((match) => match[1].split("#")[0]);
  for (const href of hrefs) {
    if (href.startsWith("/css") || href.startsWith("/js") || href.startsWith("/assets") || href === "/feed.xml" || href === "/sitemap.xml" || /\.(css|js|png|svg|woff2|xml)$/.test(href)) continue;
    if (!paths.has(href)) errors.push(`${file} missing ${href}`);
  }
}

console.log(`files ${files.length}`);
console.log(errors.length ? errors.join("\n") : "html checks ok");
if (errors.length) process.exit(1);
