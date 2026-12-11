function escapeXml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function parseBody(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function onRequest(context) {
  const origin = new URL(context.request.url).origin;
  const items = [];
  if (context.env.DB) {
    try {
      const rows = await context.env.DB.prepare(
        "SELECT id, position, updated_at, body FROM records WHERE kind = 'publication' AND status = 'published'"
      ).all();
      for (const row of rows.results || []) {
        const body = parseBody(row.body);
        if (!body || !/^[a-z0-9-]{2,80}$/.test(body.slug || "")) continue;
        items.push({
          id: row.id,
          title: body.title || body.slug,
          summary: body.summary || "",
          slug: body.slug,
          date: body.date || row.updated_at || "",
          position: Number(row.position) || 0,
          updatedAt: row.updated_at || ""
        });
      }
    } catch {
      /* Tables may be missing before engagement/content migration. */
    }
  }

  items.sort((a, b) => {
    const tb = Date.parse(b.date) || 0;
    const ta = Date.parse(a.date) || 0;
    if (tb !== ta) return tb - ta;
    return b.position - a.position;
  });

  const latest = items.slice(0, 30);
  const lastBuild = latest[0]?.updatedAt || latest[0]?.date || new Date().toISOString();
  const entries = latest.map((item) => {
    const link = `${origin}/publications/${item.slug}/`;
    const pubDate = Date.parse(item.date) ? new Date(item.date).toUTCString() : "";
    return `  <item>
    <title>${escapeXml(item.title)}</title>
    <link>${escapeXml(link)}</link>
    <guid isPermaLink="true">${escapeXml(link)}</guid>
    <description>${escapeXml(item.summary)}</description>${pubDate ? `\n    <pubDate>${pubDate}</pubDate>` : ""}
  </item>`;
  }).join("\n");

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Project Studio Design — публикации</title>
    <link>${escapeXml(origin)}/publications/</link>
    <description>Статьи, исследования и заметки Project Studio Design.</description>
    <language>ru</language>
    <lastBuildDate>${escapeXml(new Date(lastBuild).toUTCString())}</lastBuildDate>
${entries}
  </channel>
</rss>
`;

  return new Response(body, {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=300"
    }
  });
}
