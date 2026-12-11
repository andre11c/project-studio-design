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
  validateCommentInput,
  listComments,
  createComment,
  moderateComment,
  deleteComment
} = await import("../functions/lib/comments.js");
const {
  isBotUserAgent,
  normalizeViewPath,
  utcDay,
  recordSiteView,
  getSiteViewStats
} = await import("../functions/lib/views.js");
const {
  detectSource,
  parseTelegramUrl,
  parseVkUrl,
  listSources,
  importFromUrl
} = await import("../functions/lib/sources.js");

const failures = [];
function check(name, value) {
  if (!value) failures.push(name);
}

check("bot ua", isBotUserAgent("Googlebot/2.1") && isBotUserAgent("curl/8.0"));
check("human ua", !isBotUserAgent("Mozilla/5.0 Safari"));
check("path normalize", normalizeViewPath("/publications/demo/") === "/publications/demo/");
check("path rejects admin", normalizeViewPath("/admin/") === "");
check("path rejects api", normalizeViewPath("/api/views") === "");
check("utc day shape", /^\d{4}-\d{2}-\d{2}$/.test(utcDay()));

check("detect telegram", detectSource(new URL("https://t.me/channel/12")) === "telegram");
check("detect vk", detectSource(new URL("https://vk.com/wall-123_45")) === "vk");
check("detect vc", detectSource(new URL("https://vc.ru/ai/1")) === "vc.ru");

const tg = parseTelegramUrl(new URL("https://t.me/s/projectstudio/42"));
check("telegram parse public", !tg.error && tg.channelUsername === "projectstudio" && tg.messageId === 42 && tg.externalId === "tg:@projectstudio:42");
const tgPrivate = parseTelegramUrl(new URL("https://t.me/c/1234567890/7"));
check("telegram parse private", !tgPrivate.error && tgPrivate.channelId === "-1001234567890" && tgPrivate.messageId === 7);

const vk = parseVkUrl(new URL("https://vk.com/wall-1_2"));
check("vk parse", !vk.error && vk.ownerId === -1 && vk.postId === 2 && vk.externalId === "vk:-1_2");

const sources = listSources({});
check("telegram readiness honest", sources.find((item) => item.id === "telegram")?.readiness === "partial");
check("vk without token partial", sources.find((item) => item.id === "vk")?.readiness === "partial");
check("vk with token live", listSources({ VK_ACCESS_TOKEN: "x" }).find((item) => item.id === "vk")?.readiness === "live");

const tgImport = await importFromUrl("https://t.me/demochan/3", {});
check("telegram import partial", tgImport.source === "telegram" && tgImport.needs_manual && tgImport.externalId === "tg:@demochan:3");
const vkImport = await importFromUrl("https://vk.com/wall-10_20", {});
check("vk import partial without token", vkImport.source === "vk" && vkImport.needs_manual && vkImport.ownerId === -10);

check("comment honeypot", validateCommentInput({
  publicationId: "11111111-1111-1111-1111-111111111111",
  authorName: "Имя",
  body: "Текст комментария",
  website: "https://spam.test"
}).error);
check("comment ok", !validateCommentInput({
  publicationId: "11111111-1111-1111-1111-111111111111",
  authorName: "Имя",
  body: "Нормальный текст комментария"
}).error);
check("comment xss name", validateCommentInput({
  publicationId: "11111111-1111-1111-1111-111111111111",
  authorName: "<script>",
  body: "Нормальный текст"
}).error);

function memoryDb(seed = {}) {
  const tables = {
    site_views_daily: [...(seed.site_views_daily || [])],
    site_view_dedup: [...(seed.site_view_dedup || [])],
    comments: [...(seed.comments || [])]
  };

  function prepare(sql) {
    const text = String(sql);
    return {
      bind(...args) {
        const bound = args;
        return {
          async first() {
            if (/FROM site_view_dedup WHERE dedup_key/.test(text)) {
              return tables.site_view_dedup.find((row) => row.dedup_key === bound[0]) || null;
            }
            if (/COUNT\(\*\) AS n FROM comments/.test(text)) {
              const n = tables.comments.filter((row) => row.ip_hash === bound[0] && row.created_at >= bound[1]).length;
              return { n };
            }
            return null;
          },
          async all() {
            if (/FROM site_views_daily/.test(text)) {
              let rows = tables.site_views_daily.filter((row) => row.day >= bound[bound.length - 1] || bound.length === 1);
              if (/path = \?/.test(text)) rows = rows.filter((row) => row.path === bound[0]);
              return { results: rows };
            }
            if (/FROM comments WHERE publication_id/.test(text)) {
              return {
                results: tables.comments
                  .filter((row) => row.publication_id === bound[0] && row.status === "approved")
                  .slice(0, bound[1])
              };
            }
            if (/FROM comments WHERE status = 'pending'/.test(text)) {
              return { results: tables.comments.filter((row) => row.status === "pending").slice(0, bound[0]) };
            }
            if (/FROM comments ORDER BY created_at DESC/.test(text)) {
              return { results: [...tables.comments].slice(0, bound[0]) };
            }
            return { results: [] };
          },
          async run() {
            if (/INSERT INTO site_view_dedup/.test(text)) {
              tables.site_view_dedup.push({
                dedup_key: bound[0],
                path: bound[1],
                day: bound[2],
                seen_at: bound[3]
              });
              return { success: true };
            }
            if (/INSERT INTO site_views_daily/.test(text)) {
              const existing = tables.site_views_daily.find((row) => row.path === bound[0] && row.day === bound[1]);
              if (existing) existing.views += 1;
              else tables.site_views_daily.push({ path: bound[0], day: bound[1], views: 1 });
              return { success: true };
            }
            if (/DELETE FROM site_view_dedup/.test(text)) {
              for (let i = tables.site_view_dedup.length - 1; i >= 0; i -= 1) {
                if (tables.site_view_dedup[i].day < bound[0]) tables.site_view_dedup.splice(i, 1);
              }
              return { success: true };
            }
            if (/INSERT INTO comments/.test(text)) {
              tables.comments.push({
                id: bound[0],
                publication_id: bound[1],
                author_name: bound[2],
                body: bound[3],
                status: "pending",
                created_at: bound[4],
                ip_hash: bound[5],
                parent_id: bound[6]
              });
              return { success: true };
            }
            if (/UPDATE comments SET status/.test(text)) {
              const row = tables.comments.find((item) => item.id === bound[1]);
              if (row) row.status = bound[0];
              return { success: true };
            }
            if (/DELETE FROM comments WHERE id/.test(text)) {
              const index = tables.comments.findIndex((item) => item.id === bound[0]);
              if (index >= 0) tables.comments.splice(index, 1);
              return { success: true };
            }
            return { success: true };
          }
        };
      }
    };
  }

  return { DB: { prepare }, _tables: tables };
}

const viewReq = new Request("https://example.test/api/views", {
  method: "POST",
  headers: { "user-agent": "Mozilla/5.0", "cf-connecting-ip": "203.0.113.10" }
});
const db = memoryDb();
const first = await recordSiteView(viewReq, db, "/publications/demo/");
const second = await recordSiteView(viewReq, db, "/publications/demo/");
check("view counted once", first.ok && first.counted === true);
check("view deduped", second.ok && second.counted === false && second.reason === "duplicate");

const botReq = new Request("https://example.test/api/views", {
  method: "POST",
  headers: { "user-agent": "Googlebot", "cf-connecting-ip": "203.0.113.11" }
});
const bot = await recordSiteView(botReq, db, "/about/");
check("bot skipped", bot.ok && bot.counted === false && bot.reason === "bot");

const stats = await getSiteViewStats(db, { days: 7 });
check("stats total", stats.ok && stats.total === 1 && stats.metric === "site_views");

const commentDb = memoryDb();
const commentReq = new Request("https://example.test/api/comments", {
  method: "POST",
  headers: { "cf-connecting-ip": "198.51.100.4", "user-agent": "Mozilla/5.0" }
});
const created = await createComment(commentReq, commentDb, {
  publicationId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  authorName: "Читатель",
  body: "Интересный материал, спасибо."
});
check("comment created pending", created.ok && created.comment.status === "pending");
const listedPublic = await listComments(commentDb, {
  publicationId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  status: "approved"
});
check("pending hidden from public", listedPublic.ok && listedPublic.comments.length === 0);
const approved = await moderateComment(commentDb, created.comment.id, "approved");
check("comment approved", approved.ok && approved.status === "approved");
const listedAfter = await listComments(commentDb, {
  publicationId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  status: "approved"
});
check("approved visible", listedAfter.ok && listedAfter.comments.length === 1);
const removed = await deleteComment(commentDb, created.comment.id);
check("comment deleted", removed.ok);

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("engagement checks ok");
