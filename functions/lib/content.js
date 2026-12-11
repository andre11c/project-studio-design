import directions from "../../content/directions.json";
import products from "../../content/products.json";
import platforms from "../../content/platforms.json";
import { defaults } from "./defaults.js";
import { plans } from "./html.js";
import { applyShell } from "./shell.js";
import { publicHttpsUrl, sanitizeBlocks } from "./guards.js";

const categories = [
  { id: "articles", title: "Статьи", text: "Законченные тексты о дизайне, интерфейсе и собственной работе проекта." },
  { id: "research", title: "Исследования", text: "Проверки, разборы и зафиксированные наблюдения." },
  { id: "education", title: "Образование", text: "Учебные материалы, которыми можно пользоваться отдельно от короткой заметки." },
  { id: "notes", title: "Заметки", text: "Короткие записи, если для них достаточно одной карточки." }
];

export const coreDirectionSlugs = new Set(directions.map((item) => item.slug));
export const coreProductIds = new Set(["studio-color", "teny", "statistic"]);
export const corePlatformIds = new Set(["pinterest", "vk", "telegram", "instagram", "youtube", "dzen", "rutube", "twitch", "github"]);
export const coreCategoryIds = new Set(categories.map((item) => item.id));

function withIds(items, ids) {
  return items.map((item, index) => ({
    ...item,
    id: ids[index],
    status: item.status || "published",
    visibility: "published",
    position: index
  }));
}

export function baseline() {
  return {
    pages: structuredClone(defaults.pages),
    directions: directions.map((item, index) => ({ ...item, status: "published", position: index })),
    products: withIds(products, ["studio-color", "teny", "statistic"]),
    platforms: withIds(platforms, [...corePlatformIds]),
    categories: categories.map((item, index) => ({ ...item, position: index })),
    publications: []
  };
}

function overlay(base, records) {
  const state = structuredClone(base);
  for (const record of records) {
    let body;
    try {
      body = JSON.parse(record.body);
    } catch {
      continue;
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) continue;
    if (record.kind === "page" && state.pages[record.id]) state.pages[record.id] = body;
    if (record.kind === "direction") {
      const index = state.directions.findIndex((item) => item.slug === record.id);
      const next = { ...body, slug: record.id, status: record.status, position: record.position };
      if (index >= 0) state.directions[index] = next;
      else state.directions.push(next);
    }
    if (record.kind === "product") {
      const index = state.products.findIndex((item) => item.id === record.id);
      const next = { ...body, id: record.id, status: body.status, visibility: record.status, position: record.position };
      if (index >= 0) state.products[index] = next;
      else state.products.push(next);
    }
    if (record.kind === "platform") {
      const index = state.platforms.findIndex((item) => item.id === record.id);
      const next = { ...body, id: record.id, status: record.status, position: record.position };
      if (index >= 0) state.platforms[index] = next;
      else state.platforms.push(next);
    }
    if (record.kind === "category") {
      const index = state.categories.findIndex((item) => item.id === record.id);
      const next = { ...body, id: record.id, position: record.position };
      if (index >= 0) state.categories[index] = next;
      else state.categories.push(next);
    }
    if (record.kind === "publication") {
      state.publications.push({ ...body, id: record.id, status: record.status, position: record.position });
    }
  }
  const sort = (items) => items.sort((a, b) => a.position - b.position);
  sort(state.directions);
  sort(state.products);
  sort(state.platforms);
  sort(state.categories);
  sort(state.publications);
  return state;
}

export async function loadState(env) {
  const base = baseline();
  let records = [];
  if (env.DB) {
    try {
      records = (await env.DB.prepare("SELECT id, kind, status, position, body FROM records").all()).results || [];
    } catch {
      records = [];
    }
  }
  const state = overlay(base, records);
  state.categories.forEach((item) => { item.locked = coreCategoryIds.has(item.id); });
  return state;
}

export async function saveRecord(env, record) {
  await env.DB.prepare(
    "INSERT INTO records (id, kind, status, position, updated_at, body) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, status = excluded.status, position = excluded.position, updated_at = excluded.updated_at, body = excluded.body"
  ).bind(record.id, record.kind, record.status, record.position, new Date().toISOString(), JSON.stringify(record.body)).run();
}

export async function deleteRecord(env, id) {
  await env.DB.prepare("DELETE FROM records WHERE id = ?").bind(id).run();
}

export function cleanLink(value) {
  if (!value) return "";
  const url = publicHttpsUrl(value);
  return url ? url.toString() : null;
}

const CYRILLIC_SLUG = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "i",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya"
};

/** Builds a URL slug from a title. Russian letters are transliterated to Latin. */
export function slugFromTitle(value) {
  const raw = String(value || "").trim().toLowerCase();
  let out = "";
  for (const char of raw) {
    if (CYRILLIC_SLUG[char] !== undefined) out += CYRILLIC_SLUG[char];
    else if (/[a-z0-9]/.test(char)) out += char;
    else if (/[\s._—–-]/.test(char)) out += "-";
  }
  return out.replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80).replace(/-$/g, "");
}

/**
 * Normalize CMS / API publication payloads into a D1 record.
 * HTTP 400 causes returned as `{ error }`:
 * - empty title or summary
 * - slug missing/invalid after transliteration
 * - non-HTTPS / private sourceUrl (whitespace-only is treated as empty)
 * - invalid category id
 */
export function publicationFrom(input, id) {
  const title = String(input?.title || "").trim().slice(0, 300);
  const summary = String(input?.summary || "").trim().slice(0, 1000);
  if (!title || !summary) return { error: "Нужны заголовок и описание." };

  const rawSlug = String(input?.slug || "").trim().toLowerCase() || slugFromTitle(title);
  const slug = rawSlug;
  if (!/^[a-z0-9-]{2,80}$/.test(slug)) {
    return { error: "Нужен адрес из латинских букв, цифр и дефиса." };
  }

  const rawSource = String(input?.sourceUrl || "").trim();
  const source = rawSource ? publicHttpsUrl(rawSource) : null;
  if (rawSource && !source) {
    return { error: "Ссылка на оригинал должна быть публичным HTTPS-адресом." };
  }

  const category = String(input?.category || "articles").trim().toLowerCase() || "articles";
  if (!/^[a-z0-9-]{2,40}$/.test(category)) return { error: "Категория: латиница и дефис." };

  // Empty string / undefined → Date.now(); numeric strings and numbers preserved.
  const positionRaw = input?.position === "" || input?.position === null || input?.position === undefined
    ? Number.NaN
    : Number(input.position);
  const position = Number.isFinite(positionRaw) ? positionRaw : Date.now();

  return {
    id,
    kind: "publication",
    status: input?.status === "published" ? "published" : "draft",
    position,
    body: {
      slug,
      title,
      summary,
      category,
      date: String(input?.date || new Date().toISOString().slice(0, 10)).trim().slice(0, 32) || new Date().toISOString().slice(0, 10),
      author: String(input?.author || "").trim().slice(0, 200),
      sourceName: String(input?.sourceName || "").trim().slice(0, 200),
      sourceUrl: source ? source.toString() : "",
      externalId: String(input?.externalId || "").trim().slice(0, 120),
      coverKey: /^[0-9a-f-]{36}$/i.test(String(input?.coverKey || "").trim()) ? String(input.coverKey).trim() : "",
      blocks: sanitizeBlocks(input?.blocks)
    }
  };
}

export async function rebuild(env, request) {
  if (!env.DB || !env.ASSETS) return;
  const state = await loadState(env);
  const now = new Date().toISOString();
  const keep = new Set();
  for (const plan of plans(state)) {
    const shellResponse = await env.ASSETS.fetch(new URL(plan.shell, request.url));
    if (!shellResponse.ok) continue;
    const html = applyShell(await shellResponse.text(), plan);
    await env.DB.prepare(
      "INSERT INTO page_cache (path, html, updated_at) VALUES (?, ?, ?) ON CONFLICT(path) DO UPDATE SET html = excluded.html, updated_at = excluded.updated_at"
    ).bind(plan.path, html, now).run();
    keep.add(plan.path);
  }
  const cached = await env.DB.prepare("SELECT path FROM page_cache").all();
  for (const row of cached.results || []) {
    if (!keep.has(row.path)) await env.DB.prepare("DELETE FROM page_cache WHERE path = ?").bind(row.path).run();
  }
}
