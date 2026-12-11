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
  isAllowedViewPath,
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
const { readJsonLimited } = await import("../functions/lib/guards.js");

const failures = [];
function check(name, value) {
  if (!value) failures.push(name);
}

check("bot ua", isBotUserAgent("Googlebot/2.1") && isBotUserAgent("curl/8.0") && isBotUserAgent("HeadlessChrome"));
check("human ua", !isBotUserAgent("Mozilla/5.0 Safari"));
check("path normalize", normalizeViewPath("/publications/demo/") === "/publications/demo/");
check("path canonicalize no slash", normalizeViewPath("/about") === "/about/");
check("path rejects admin", normalizeViewPath("/admin/") === "");
check("path rejects api", normalizeViewPath("/api/views") === "");
check("allowed publication path", isAllowedViewPath("/publications/demo/"));
check("allowed studio hash", isAllowedViewPath("/studio-hash/"));
check("allowed about after canonicalize", isAllowedViewPath(normalizeViewPath("/about")));
check("reject invented path", !isAllowedViewPath("/hack/pwn/"));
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
check("comment spam urls", validateCommentInput({
  publicationId: "11111111-1111-1111-1111-111111111111",
  authorName: "Имя",
  body: "Смотри https://a.test и https://b.test и https://c.test сразу"
}).error);

const oversized = await readJsonLimited(new Request("https://example.test/api/views", {
  method: "POST",
  headers: { "content-length": "99999", "content-type": "application/json" },
  body: "{}"
}), 4096);
check("json size rejected by content-length", oversized.status === 413);

function memoryDb(seed = {}) {
  const tables = {
    site_views_daily: [...(seed.site_views_daily || [])],
    site_view_dedup: [...(seed.site_view_dedup || [])],
    site_view_budget: [...(seed.site_view_budget || [])],
    comments: [...(seed.comments || [])],
    comment_rate: [...(seed.comment_rate || [])],
    records: [...(seed.records || [])]
  };

  function prepare(sql) {
    const text = String(sql);
    return {
      async run() {
        return this.bind().run();
      },
      bind(...args) {
        const bound = args;
        return {
          async first() {
            if (/FROM site_view_budget WHERE visitor_hash/.test(text)) {
              return tables.site_view_budget.find((row) => row.visitor_hash === bound[0] && row.day === bound[1]) || null;
            }
            if (/FROM records WHERE id/.test(text)) {
              return tables.records.find((row) => row.id === bound[0] && row.kind === "publication") || null;
            }
            if (/FROM comments WHERE id = \?/.test(text) && !/DELETE/.test(text)) {
              return tables.comments.find((row) => row.id === bound[0]) || null;
            }
            return null;
          },
          async all() {
            if (/FROM site_views_daily/.test(text)) {
              let rows = tables.site_views_daily.filter((row) => row.day >= bound[bound.length - 1]);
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
            if (/INSERT OR IGNORE INTO site_view_budget/.test(text)) {
              const exists = tables.site_view_budget.some((row) => row.visitor_hash === bound[0] && row.day === bound[1]);
              if (!exists) tables.site_view_budget.push({ visitor_hash: bound[0], day: bound[1], counted: 0 });
              return { success: true, meta: { changes: exists ? 0 : 1 } };
            }
            if (/INSERT OR IGNORE INTO site_view_dedup/.test(text)) {
              const exists = tables.site_view_dedup.some((row) => row.dedup_key === bound[0]);
              if (!exists) {
                tables.site_view_dedup.push({
                  dedup_key: bound[0],
                  path: bound[1],
                  day: bound[2],
                  seen_at: bound[3]
                });
                return { success: true, meta: { changes: 1 } };
              }
              return { success: true, meta: { changes: 0 } };
            }
            if (/INSERT INTO site_views_daily/.test(text)) {
              const existing = tables.site_views_daily.find((row) => row.path === bound[0] && row.day === bound[1]);
              if (existing) existing.views += 1;
              else tables.site_views_daily.push({ path: bound[0], day: bound[1], views: 1 });
              return { success: true, meta: { changes: 1 } };
            }
            if (/UPDATE site_view_budget SET counted/.test(text)) {
              const row = tables.site_view_budget.find((item) => item.visitor_hash === bound[0] && item.day === bound[1]);
              if (row && row.counted < bound[2]) {
                row.counted += 1;
                return { success: true, meta: { changes: 1 } };
              }
              return { success: true, meta: { changes: 0 } };
            }
            if (/DELETE FROM site_view_dedup/.test(text) || /DELETE FROM site_view_budget/.test(text)) {
              const table = /dedup/.test(text) ? tables.site_view_dedup : tables.site_view_budget;
              for (let i = table.length - 1; i >= 0; i -= 1) {
                if (table[i].day < bound[0]) table.splice(i, 1);
              }
              return { success: true, meta: { changes: 1 } };
            }
            if (/INSERT OR IGNORE INTO comment_rate/.test(text)) {
              const exists = tables.comment_rate.some((row) => row.visitor_hash === bound[0] && row.window_start === bound[1]);
              if (!exists) tables.comment_rate.push({ visitor_hash: bound[0], window_start: bound[1], count: 0 });
              return { success: true, meta: { changes: exists ? 0 : 1 } };
            }
            if (/UPDATE comment_rate SET count/.test(text)) {
              const row = tables.comment_rate.find((item) => item.visitor_hash === bound[0] && item.window_start === bound[1]);
              if (row && row.count < bound[2]) {
                row.count += 1;
                return { success: true, meta: { changes: 1 } };
              }
              return { success: true, meta: { changes: 0 } };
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
              return { success: true, meta: { changes: 1 } };
            }
            if (/UPDATE comments SET status/.test(text)) {
              const row = tables.comments.find((item) => item.id === bound[1]);
              if (row) {
                row.status = bound[0];
                return { success: true, meta: { changes: 1 } };
              }
              return { success: true, meta: { changes: 0 } };
            }
            if (/DELETE FROM comments WHERE id/.test(text)) {
              const index = tables.comments.findIndex((item) => item.id === bound[0]);
              if (index >= 0) {
                tables.comments.splice(index, 1);
                return { success: true, meta: { changes: 1 } };
              }
              return { success: true, meta: { changes: 0 } };
            }
            return { success: true, meta: { changes: 0 } };
          }
        };
      }
    };
  }

  return { DB: { prepare }, _tables: tables, ADMIN_PASSWORD_SALT: "test-salt" };
}

check("views without db", (await recordSiteView(
  new Request("https://example.test/api/views", { method: "POST", headers: { "user-agent": "Mozilla/5.0", "cf-connecting-ip": "1.1.1.1" } }),
  {},
  "/about/"
)).status === 503);

const viewReq = new Request("https://example.test/api/views", {
  method: "POST",
  headers: { "user-agent": "Mozilla/5.0", "cf-connecting-ip": "203.0.113.10" }
});
const db = memoryDb();
const first = await recordSiteView(viewReq, db, "/publications/demo/");
const second = await recordSiteView(viewReq, db, "/publications/demo/");
check("view counted once", first.ok && first.counted === true);
check("view deduped", second.ok && second.counted === false && second.reason === "duplicate");

const uaRotate = new Request("https://example.test/api/views", {
  method: "POST",
  headers: { "user-agent": "Mozilla/5.0 Different-UA", "cf-connecting-ip": "203.0.113.10" }
});
const rotated = await recordSiteView(uaRotate, db, "/publications/demo/");
check("ua rotate does not inflate same path", rotated.ok && rotated.counted === false && rotated.reason === "duplicate");

const invented = await recordSiteView(viewReq, db, "/not-a-real-section/");
check("invented path rejected", !invented.ok && invented.status === 400);

const botReq = new Request("https://example.test/api/views", {
  method: "POST",
  headers: { "user-agent": "Googlebot", "cf-connecting-ip": "203.0.113.11" }
});
const bot = await recordSiteView(botReq, db, "/about/");
check("bot skipped", bot.ok && bot.counted === false && bot.reason === "bot");

const noIp = await recordSiteView(new Request("https://example.test/api/views", {
  method: "POST",
  headers: { "user-agent": "Mozilla/5.0" }
}), db, "/about/");
check("missing ip not counted", noIp.ok && noIp.counted === false && noIp.reason === "no_ip");

const stats = await getSiteViewStats(db, { days: 7 });
check("stats total", stats.ok && stats.total === 1 && stats.metric === "site_views");

const pubId = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const commentDb = memoryDb({
  records: [{ id: pubId, kind: "publication", status: "published" }]
});
const commentReq = new Request("https://example.test/api/comments", {
  method: "POST",
  headers: { "cf-connecting-ip": "198.51.100.4", "user-agent": "Mozilla/5.0" }
});
const missingPub = await createComment(commentReq, memoryDb({ records: [] }), {
  publicationId: pubId,
  authorName: "Читатель",
  body: "Интересный материал, спасибо."
});
check("comment requires publication", !missingPub.ok && missingPub.status === 404);

const created = await createComment(commentReq, commentDb, {
  publicationId: pubId,
  authorName: "Читатель",
  body: "Интересный материал, спасибо."
});
check("comment created pending", created.ok && created.comment.status === "pending");
const listedPublic = await listComments(commentDb, {
  publicationId: pubId,
  status: "approved"
});
check("pending hidden from public", listedPublic.ok && listedPublic.comments.length === 0);
const approved = await moderateComment(commentDb, created.comment.id, "approved");
check("comment approved", approved.ok && approved.status === "approved");
const listedAfter = await listComments(commentDb, {
  publicationId: pubId,
  status: "approved"
});
check("approved visible", listedAfter.ok && listedAfter.comments.length === 1);
const missingMod = await moderateComment(commentDb, "00000000-0000-0000-0000-000000000000", "approved");
check("moderate missing 404", !missingMod.ok && missingMod.status === 404);
const removed = await deleteComment(commentDb, created.comment.id);
check("comment deleted", removed.ok);
const removedAgain = await deleteComment(commentDb, created.comment.id);
check("delete missing 404", !removedAgain.ok && removedAgain.status === 404);

const rateDb = memoryDb({
  records: [{ id: pubId, kind: "publication", status: "published" }]
});
const rateReq = new Request("https://example.test/api/comments", {
  method: "POST",
  headers: { "cf-connecting-ip": "198.51.100.9", "user-agent": "Mozilla/5.0" }
});
let rateHits = 0;
for (let i = 0; i < 4; i += 1) {
  const result = await createComment(rateReq, rateDb, {
    publicationId: pubId,
    authorName: "Читатель",
    body: `Сообщение номер ${i + 1} для проверки лимита.`
  });
  if (result.ok) rateHits += 1;
  else check(`rate limit status ${i}`, result.status === 429);
}
check("comment rate max three", rateHits === 3);

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("engagement checks ok");
