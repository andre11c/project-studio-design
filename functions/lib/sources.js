import { importPublication as importOpenGraph } from "./import.js";
import { publicHttpsUrl } from "./guards.js";
import { slugFromTitle } from "./content.js";

/**
 * Shared multi-source import adapters.
 * VC.ru uses live Open Graph fetch. Telegram/VK return structured
 * "needs_manual" results until official API tokens are configured.
 */

function hostOf(url) {
  return url.hostname.replace(/^www\./, "");
}

function detectSource(url) {
  const host = hostOf(url);
  if (host === "vc.ru" || host === "vcru.ru") return "vc.ru";
  if (host === "t.me" || host === "telegram.me") return "telegram";
  if (host === "vk.com" || host === "m.vk.com") return "vk";
  return "open-graph";
}

function manualResult(source, sourceUrl, reason) {
  return {
    manual: true,
    needs_manual: true,
    source,
    sourceUrl,
    sourceName: source,
    title: "",
    summary: "",
    coverUrl: "",
    date: "",
    author: "",
    suggestedSlug: "",
    unavailable: reason
  };
}

async function importTelegram(url) {
  // Official Bot API / channel access requires configured secrets.
  // Do not scrape private pages or invent metadata.
  return manualResult(
    "telegram",
    url.toString(),
    "Telegram import requires a configured bot token and accessible public post metadata. Fill fields manually for now."
  );
}

async function importVk(url) {
  return manualResult(
    "vk",
    url.toString(),
    "VK import requires a configured access token via official VK API. Fill fields manually for now."
  );
}

export async function importFromUrl(target) {
  const url = publicHttpsUrl(target);
  if (!url) return { error: "Нужна публичная HTTPS-ссылка." };
  const source = detectSource(url);
  if (source === "telegram") return importTelegram(url);
  if (source === "vk") return importVk(url);
  const result = await importOpenGraph(url.toString());
  if (result.error) return result;
  return {
    ...result,
    source: result.adapter || source,
    suggestedSlug: result.suggestedSlug || slugFromTitle(result.title || "")
  };
}

export function listSources() {
  return [
    { id: "vc.ru", label: "VC.ru", status: "live", mode: "open-graph" },
    { id: "open-graph", label: "Другой HTTPS URL", status: "live", mode: "open-graph" },
    { id: "telegram", label: "Telegram", status: "manual", mode: "needs_token" },
    { id: "vk", label: "VK", status: "manual", mode: "needs_token" }
  ];
}
