import { slugFromTitle } from "./content.js";
import { publicHttpsUrl } from "./guards.js";

function decode(value) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .trim();
}

function meta(html, key) {
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["'][^>]*>`, "i")
  ];
  for (const pattern of patterns) {
    const found = html.match(pattern);
    if (found) return decode(found[1]);
  }
  return "";
}

async function readLimited(response) {
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  while (received < 500000) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    chunks.push(value);
  }
  const buffer = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(buffer);
}

export async function importPublication(target) {
  let current = publicHttpsUrl(target);
  if (!current) return { error: "Нужна публичная HTTPS-ссылка." };
  for (let hop = 0; hop < 3; hop += 1) {
    const response = await fetch(current, {
      redirect: "manual",
      headers: { accept: "text/html" }
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const next = publicHttpsUrl(new URL(response.headers.get("location") || "", current).toString());
      if (!next) return { error: "Перенаправление ведёт на закрытый адрес." };
      current = next;
      continue;
    }
    if (!response.ok) {
      return { error: "Не удалось загрузить страницу источника.", sourceUrl: current.toString() };
    }
    const html = await readLimited(response);
    const host = current.hostname.replace(/^www\./, "");
    const title = meta(html, "og:title");
    const summary = meta(html, "og:description") || meta(html, "description");
    if (!title.trim()) {
      return {
        error: "Метаданные не найдены. Заполните поля вручную.",
        sourceUrl: current.toString()
      };
    }
    return {
      manual: false,
      adapter: host === "vc.ru" || host === "vcru.ru" ? "vc.ru" : "open-graph",
      title,
      summary,
      coverUrl: publicHttpsUrl(meta(html, "og:image"))?.toString() || "",
      date: (meta(html, "article:published_time") || "").slice(0, 10),
      author: meta(html, "author") || meta(html, "article:author"),
      sourceUrl: current.toString(),
      sourceName: host,
      suggestedSlug: slugFromTitle(title)
    };
  }
  return { error: "Слишком много перенаправлений.", sourceUrl: current.toString() };
}
