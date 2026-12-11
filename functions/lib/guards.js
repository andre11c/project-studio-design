const BLOCK_TYPES = new Set(["heading", "paragraph", "image", "list", "quote", "link", "divider"]);

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function isPrivateHostname(hostname) {
  const host = String(hostname || "").replace(/\.+$/, "").toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (host.includes(":")) return true;
  const parts = host.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d+$/.test(part))) return false;
  const numbers = parts.map(Number);
  if (numbers.some((number) => number > 255)) return true;
  const [a, b] = numbers;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export function publicHttpsUrl(value) {
  let url;
  try {
    url = new URL(String(value));
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || isPrivateHostname(url.hostname)) return null;
  return url;
}

export function sameOriginMutation(request) {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD") return true;
  const origin = request.headers.get("Origin");
  const marker = request.headers.get("X-PSD-Request");
  if (marker !== "1") return false;
  if (!origin) return false;
  return origin === new URL(request.url).origin;
}

/** Reject oversized JSON bodies before parse (public endpoints especially). */
export async function readJsonLimited(request, maxBytes = 16384) {
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader && Number(lengthHeader) > maxBytes) {
    return { error: "Слишком большой запрос.", status: 413 };
  }
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > maxBytes) {
    return { error: "Слишком большой запрос.", status: 413 };
  }
  if (!buffer.byteLength) return { value: null };
  try {
    const text = new TextDecoder().decode(buffer);
    return { value: JSON.parse(text) };
  } catch {
    return { error: "Некорректный JSON.", status: 400 };
  }
}

function cleanText(value, max) {
  return String(value ?? "").replace(/\u0000/g, "").trim().slice(0, max);
}

export function sanitizeBlocks(input) {
  if (!Array.isArray(input)) return [];
  const blocks = [];
  for (const block of input.slice(0, 200)) {
    if (!block || !BLOCK_TYPES.has(block.type)) continue;
    if (block.type === "divider") {
      blocks.push({ type: "divider" });
    } else if (block.type === "heading") {
      const level = block.level === 3 ? 3 : 2;
      const text = cleanText(block.text, 300);
      if (text) blocks.push({ type: "heading", level, text });
    } else if (block.type === "paragraph" || block.type === "quote") {
      const text = cleanText(block.text, 8000);
      if (text) blocks.push({ type: block.type, text });
    } else if (block.type === "list") {
      const items = Array.isArray(block.items) ? block.items.map((item) => cleanText(item, 500)).filter(Boolean).slice(0, 40) : [];
      if (items.length) blocks.push({ type: "list", ordered: Boolean(block.ordered), items });
    } else if (block.type === "link") {
      const href = publicHttpsUrl(block.href);
      const label = cleanText(block.label, 200);
      if (href && label) blocks.push({ type: "link", href: href.toString(), label });
    } else if (block.type === "image") {
      const alt = cleanText(block.alt, 200);
      const key = /^[0-9a-f-]{36}$/i.test(block.key || "") ? block.key : "";
      const remote = publicHttpsUrl(block.src);
      if (key || remote) blocks.push({ type: "image", key, src: remote ? remote.toString() : "", alt });
    }
  }
  return blocks;
}

export function renderBlocks(blocks) {
  return sanitizeBlocks(blocks).map((block) => {
    if (block.type === "heading") return `<h${block.level}>${escapeHtml(block.text)}</h${block.level}>`;
    if (block.type === "paragraph") return `<p class="prose">${escapeHtml(block.text)}</p>`;
    if (block.type === "quote") return `<blockquote class="quote">${escapeHtml(block.text)}</blockquote>`;
    if (block.type === "divider") return `<div class="divider" role="separator"></div>`;
    if (block.type === "list") {
      const tag = block.ordered ? "ol" : "ul";
      return `<${tag} class="content-list">${block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</${tag}>`;
    }
    if (block.type === "link") {
      return `<p><a class="external" href="${escapeHtml(block.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(block.label)}<span class="sr-only">, откроется в новой вкладке</span></a></p>`;
    }
    const src = block.key ? `/media/${block.key}` : block.src;
    return `<figure class="cover"><img src="${escapeHtml(src)}" alt="${escapeHtml(block.alt)}" loading="lazy" decoding="async"></figure>`;
  }).join("");
}
