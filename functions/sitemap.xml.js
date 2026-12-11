const staticPaths = [
  "/",
  "/about/",
  "/directions/",
  "/directions/graphic-design/",
  "/directions/ui-ux-design/",
  "/directions/digital-design/",
  "/directions/technology/",
  "/directions/software-development/",
  "/directions/education/",
  "/products/",
  "/publications/",
  "/studio-hash/",
  "/media/",
  "/contacts/"
];

export async function onRequest(context) {
  const origin = new URL(context.request.url).origin;
  const paths = new Set(staticPaths);
  if (context.env.DB) {
    try {
      const rows = await context.env.DB.prepare("SELECT body FROM records WHERE kind = 'publication' AND status = 'published'").all();
      for (const row of rows.results || []) {
        const body = JSON.parse(row.body);
        if (/^[a-z0-9-]{2,80}$/.test(body.slug || "")) paths.add(`/publications/${body.slug}/`);
      }
    } catch {
      /* Таблицы ещё нет: карта содержит статические адреса. */
    }
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...paths].map((path) => `  <url><loc>${origin}${path}</loc></url>`).join("\n")}\n</urlset>\n`;
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8" } });
}
