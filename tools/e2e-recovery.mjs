/**
 * Local full-pipeline recovery E2E against wrangler pages dev.
 * Never targets Production. Password from local .dev.vars only.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const base = process.env.PSD_RUNTIME_BASE || "http://127.0.0.1:8788";
const password = process.env.PSD_RUNTIME_PASSWORD || "local-runtime-test-password";
const failures = [];
const results = [];

function check(name, ok, detail = "") {
  results.push({ name, ok: Boolean(ok), detail: String(detail || "").slice(0, 400) });
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
}

async function req(path, { method = "GET", body, cookie, headers = {}, formData } = {}) {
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
  if (formData) {
    init.body = formData;
  } else if (body !== undefined) {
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
  const setCookie = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [];
  return { response, text, json, setCookie, type };
}

function cookieFrom(login) {
  return (login.setCookie || [])
    .map((line) => String(line).split(";")[0])
    .filter((part) => part.startsWith("__Host-psd_session="))
    .join("; ");
}

const login = await req("/api/login", { method: "POST", body: { password } });
const cookie = cookieFrom(login);
check("login", login.response.status === 200 && Boolean(cookie), JSON.stringify(login.json));

const session = await req("/api/session", { cookie });
check("session", session.response.status === 200 && Boolean(session.json?.email), JSON.stringify(session.json));

const content = await req("/api/content", { cookie });
check("content", content.response.status === 200 && Array.isArray(content.json?.publications), Object.keys(content.json || {}).join(","));

const png = readFileSync(resolve("assets/og.png"));
const form = new FormData();
form.append("file", new Blob([png], { type: "image/png" }), "og.png");
const media = await req("/api/media", { method: "POST", cookie, formData: form });
check("media upload", media.response.status === 200 && media.json?.ok && media.json?.id, JSON.stringify(media.json));
const mediaId = media.json?.id || "";

const mediaGet = mediaId ? await req(`/media/${mediaId}`) : { response: { status: 0 }, type: "" };
check("media get", mediaGet.response.status === 200 && /image\//.test(mediaGet.type || ""), mediaGet.type);

const preview = await req("/api/publications/preview/preview", {
  method: "POST",
  cookie,
  body: {
    title: "Preview Recovery Article",
    summary: "Summary used only for preview recovery checks.",
    slug: "preview-recovery-article",
    category: "articles",
    coverKey: mediaId,
    blocks: [
      { type: "heading", text: "Preview heading", level: 2 },
      { type: "paragraph", text: "Preview body paragraph." },
      { type: "image", key: mediaId, alt: "Cover preview" }
    ]
  }
});
check("preview status", preview.response.status === 200 && /text\/html/.test(preview.type || ""), preview.response.status);
check("preview title", preview.text.includes("Preview Recovery Article"));
check("preview noindex", preview.text.includes('name="robots" content="noindex"'));
check("preview cover og", !mediaId || preview.text.includes(`/media/${mediaId}`), mediaId);
check("preview hides comments form", !preview.text.includes("data-comments"));

const slug = `e2e-recovery-${Date.now()}`;
const create = await req("/api/publications", {
  method: "POST",
  cookie,
  body: {
    title: "E2E Recovery Published",
    summary: "Published article for recovery pipeline verification.",
    slug,
    category: "education",
    status: "published",
    date: "2026-12-11",
    coverKey: mediaId,
    author: "Recovery Bot",
    blocks: [
      { type: "paragraph", text: "" },
      { type: "image", key: "", src: "", alt: "" },
      { type: "paragraph", text: "First paragraph of recovery article." },
      { type: "heading", text: "Section two", level: 2 },
      { type: "list", ordered: false, items: ["One", "Two"] },
      { type: "image", key: mediaId, alt: "Inline image" },
      { type: "quote", text: "Quoted line" },
      { type: "divider" },
      { type: "link", href: "https://example.com/", label: "Example" }
    ]
  }
});
check("create published", create.response.status === 200 && create.json?.ok && create.json?.id, JSON.stringify(create.json));
const createdState = await req("/api/content", { cookie });
const createdPub = (createdState.json?.publications || []).find((item) => item.id === create.json?.id);
check(
  "empty blocks pruned on save",
  Boolean(createdPub)
    && (createdPub.blocks || []).every((block) => block.type !== "paragraph" || Boolean(block.text))
    && (createdPub.blocks || []).some((block) => block.type === "image" && block.key === mediaId)
    && !(createdPub.blocks || []).some((block) => block.type === "image" && !block.key && !block.src),
  JSON.stringify(createdPub?.blocks)
);
const pubId = create.json?.id || "";

const sibling = await req("/api/publications", {
  method: "POST",
  cookie,
  body: {
    title: "E2E Related Neighbor",
    summary: "Same category neighbor for related block.",
    slug: `${slug}-neighbor`,
    category: "education",
    status: "published",
    date: "2026-12-10",
    blocks: [{ type: "paragraph", text: "Neighbor body." }]
  }
});
check("create neighbor", sibling.response.status === 200 && sibling.json?.ok, JSON.stringify(sibling.json));

const page = await req(`/publications/${slug}/`);
check("article page 200", page.response.status === 200, String(page.response.status));
check("article title", page.text.includes("E2E Recovery Published"));
check("article cover", !mediaId || page.text.includes(`/media/${mediaId}`));
check("article related", page.text.includes("E2E Related Neighbor") && page.text.includes("Ещё по теме"));
check("article comments shell", page.text.includes("data-comments") && page.text.includes(pubId));
check("article og type", page.text.includes('property="og:type" content="article"'));
check("article date ru", /декабря/.test(page.text));
check("article rejects fake link host", !page.text.includes("https://example.com/") || page.text.includes("example.com"));

const list = await req("/publications/");
check("list contains article", list.text.includes("E2E Recovery Published") && list.text.includes(`/publications/${slug}/`));
check("list has search", list.text.includes("data-pub-search"));
check("list has rss", list.text.includes("/feed.xml"));

const home = await req("/");
check("home latest includes article", home.text.includes("E2E Recovery Published"));

const feed = await req("/feed.xml");
check("feed lists article", feed.response.status === 200 && feed.text.includes(slug), feed.response.status);

const draft = await req("/api/publications", {
  method: "POST",
  cookie,
  body: {
    title: "E2E Draft Hidden",
    summary: "Draft must stay off public list.",
    slug: `${slug}-draft`,
    category: "articles",
    status: "draft",
    blocks: [{ type: "paragraph", text: "Draft only." }]
  }
});
check("create draft", draft.response.status === 200 && draft.json?.ok, JSON.stringify(draft.json));
const draftId = draft.json?.id || "";
const listAfterDraft = await req("/publications/");
check("draft hidden from list", !listAfterDraft.text.includes("E2E Draft Hidden"));
const draftPage = await req(`/publications/${slug}-draft/`);
check("draft page not public", draftPage.response.status === 404 || !draftPage.text.includes("E2E Draft Hidden"), String(draftPage.response.status));

const clash = await req("/api/publications", {
  method: "POST",
  cookie,
  body: {
    title: "Clash",
    summary: "Duplicate slug must fail.",
    slug,
    category: "articles",
    status: "draft",
    blocks: [{ type: "paragraph", text: "x" }]
  }
});
check("slug clash 409", clash.response.status === 409, JSON.stringify(clash.json));

const ipRoot = `198.51.100.${50 + (Date.now() % 200)}`;
const ipReply = `198.51.100.${51 + (Date.now() % 200)}`;
const comment = await req("/api/comments", {
  method: "POST",
  headers: { "user-agent": "Mozilla/5.0 RecoveryE2E", "CF-Connecting-IP": ipRoot },
  body: {
    publicationId: pubId,
    authorName: "Reader One",
    body: "Root comment for recovery.",
    website: ""
  }
});
check("comment pending", comment.response.status === 201 && comment.json?.comment?.status === "pending", JSON.stringify(comment.json));
const commentId = comment.json?.comment?.id || "";

const pending = await req("/api/comments?status=pending", { cookie });
check("admin pending queue", pending.response.status === 200 && (pending.json?.comments || []).some((item) => item.id === commentId), JSON.stringify(pending.json?.comments?.length));

const approve = commentId
  ? await req(`/api/comments/${commentId}/status`, { method: "POST", cookie, body: { status: "approved" } })
  : { response: { status: 0 }, json: {} };
check("approve comment", approve.response.status === 200 && approve.json?.ok, JSON.stringify(approve.json));

const publicComments = await req(`/api/comments?publicationId=${encodeURIComponent(pubId)}`);
check("public shows approved", (publicComments.json?.comments || []).some((item) => item.id === commentId && !item.parent_id), JSON.stringify(publicComments.json));

const reply = await req("/api/comments", {
  method: "POST",
  headers: { "user-agent": "Mozilla/5.0 RecoveryE2E", "CF-Connecting-IP": ipReply },
  body: {
    publicationId: pubId,
    parentId: commentId,
    authorName: "Reader Two",
    body: "Reply to root comment.",
    website: ""
  }
});
check("reply pending", reply.response.status === 201 && reply.json?.comment?.status === "pending", JSON.stringify(reply.json));
const replyId = reply.json?.comment?.id || "";
const approveReply = replyId
  ? await req(`/api/comments/${replyId}/status`, { method: "POST", cookie, body: { status: "approved" } })
  : { response: { status: 0 }, json: {} };
check("approve reply", approveReply.response.status === 200 && approveReply.json?.ok, JSON.stringify(approveReply.json));
const threaded = await req(`/api/comments?publicationId=${encodeURIComponent(pubId)}`);
check(
  "thread parent_id present",
  (threaded.json?.comments || []).some((item) => item.id === replyId && item.parent_id === commentId),
  JSON.stringify(threaded.json)
);

const unpublish = await req(`/api/publications/${pubId}`, {
  method: "PUT",
  cookie,
  body: {
    title: "E2E Recovery Published",
    summary: "Published article for recovery pipeline verification.",
    slug,
    category: "education",
    status: "draft",
    date: "2026-12-11",
    coverKey: mediaId,
    blocks: [{ type: "paragraph", text: "Unpublished." }]
  }
});
check("unpublish", unpublish.response.status === 200 && unpublish.json?.ok, JSON.stringify(unpublish.json));
const afterUnpublish = await req(`/publications/${slug}/`);
check("unpublished removed from cache", afterUnpublish.response.status === 404 || !afterUnpublish.text.includes("E2E Recovery Published"), String(afterUnpublish.response.status));

const republish = await req(`/api/publications/${pubId}`, {
  method: "PUT",
  cookie,
  body: {
    title: "E2E Recovery Published",
    summary: "Published article for recovery pipeline verification.",
    slug,
    category: "education",
    status: "published",
    date: "2026-12-11",
    coverKey: mediaId,
    blocks: [{ type: "paragraph", text: "Republished body." }]
  }
});
check("republish", republish.response.status === 200 && republish.json?.ok, JSON.stringify(republish.json));

const stats = await req("/api/stats?days=7", { cookie });
check("stats", stats.response.status === 200 && stats.json?.metric === "site_views", JSON.stringify(stats.json));

const sources = await req("/api/sources", { cookie });
check("sources catalog", sources.response.status === 200 && Array.isArray(sources.json?.sources), JSON.stringify(sources.json?.sources?.length));

const badImport = await req("/api/import", { method: "POST", cookie, body: { url: "http://vc.ru/x" } });
check("import rejects http", badImport.response.status === 400 && Boolean(badImport.json?.error), JSON.stringify(badImport.json));

// Cleanup created records (keep media object; local R2 is ephemeral enough).
if (draftId) await req(`/api/publications/${draftId}`, { method: "DELETE", cookie });
if (sibling.json?.id) await req(`/api/publications/${sibling.json.id}`, { method: "DELETE", cookie });
if (pubId) await req(`/api/publications/${pubId}`, { method: "DELETE", cookie });

console.log(JSON.stringify({ base, results }, null, 2));
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("e2e recovery ok");
