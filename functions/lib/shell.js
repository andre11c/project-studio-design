import { escapeHtml } from "./guards.js";

function put(html, pattern, value) {
  return html.replace(pattern, (_match, start, end) => `${start}${escapeHtml(value)}${end}`);
}

export function applyShell(html, plan) {
  let next = html.replace(/ aria-current="page"/g, "");
  next = next.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeHtml(plan.title)}</title>`);
  next = put(next, /(<meta name="description" content=")[^"]*(")/, plan.description);
  next = put(next, /(<meta property="og:title" content=")[^"]*(")/, plan.title);
  next = put(next, /(<meta property="og:description" content=")[^"]*(")/, plan.description);
  if (plan.ogType) {
    next = put(next, /(<meta property="og:type" content=")[^"]*(")/, plan.ogType);
  }
  if (plan.ogImage) {
    next = put(next, /(<meta property="og:image" content=")[^"]*(")/, plan.ogImage);
    next = put(next, /(<meta name="twitter:image" content=")[^"]*(")/, plan.ogImage);
  }
  if (plan.ogImageAlt) {
    next = put(next, /(<meta property="og:image:alt" content=")[^"]*(")/, plan.ogImageAlt);
  }
  next = next.replace(/<link rel="canonical" href="[^"]*">/, () => `<link rel="canonical" href="${escapeHtml(plan.path)}">`);
  if (plan.feed) {
    if (!next.includes('type="application/rss+xml"')) {
      next = next.replace(
        /<link rel="canonical" href="[^"]*">/,
        (match) => `${match}\n  <link rel="alternate" type="application/rss+xml" title="Публикации Project Studio Design" href="/feed.xml">`
      );
    }
  }
  if (plan.jsonLd) {
    const payload = `<script type="application/ld+json">${JSON.stringify(plan.jsonLd).replace(/</g, "\\u003c")}</script>`;
    if (next.includes('type="application/ld+json"')) {
      next = next.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, payload);
    } else {
      next = next.replace("</head>", `  ${payload}\n</head>`);
    }
  }
  if (plan.current === "/") {
    next = next.replace('<a href="/">Главная</a>', '<a href="/" aria-current="page">Главная</a>');
  } else {
    next = next.replace(`<a href="${plan.current}">`, `<a href="${plan.current}" aria-current="page">`);
  }
  return next.replace(/<main id="content">[\s\S]*<\/main>/, () => `<main id="content">${plan.main}</main>`);
}

export function absoluteMeta(html, origin) {
  const found = html.match(/<link rel="canonical" href="([^"]*)">/);
  const canonicalPath = !found || found[1].startsWith("http") ? (found ? new URL(found[1]).pathname : "/") : found[1];
  let next = html.replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${origin}${canonicalPath}">`);
  next = next.replace(/<meta property="og:image" content="(\/[^"]*)">/g, (_, path) => `<meta property="og:image" content="${origin}${path}">`);
  next = next.replace(/<meta name="twitter:image" content="(\/[^"]*)">/g, (_, path) => `<meta name="twitter:image" content="${origin}${path}">`);
  if (!next.includes('property="og:url"')) {
    next = next.replace(
      '<meta property="og:site_name" content="Project Studio Design">',
      `<meta property="og:site_name" content="Project Studio Design">\n  <meta property="og:url" content="${origin}${canonicalPath}">`
    );
  }
  if (!next.includes('name="twitter:title"')) {
    const title = next.match(/<meta property="og:title" content="([^"]*)">/);
    const description = next.match(/<meta property="og:description" content="([^"]*)">/);
    if (title) {
      const tags = `  <meta name="twitter:title" content="${title[1]}">${description ? `\n  <meta name="twitter:description" content="${description[1]}">` : ""}\n  `;
      next = next.includes('name="twitter:card"')
        ? next.replace('<meta name="twitter:card"', `${tags}<meta name="twitter:card"`)
        : next.replace("</head>", `${tags}</head>`);
    }
  }
  return next;
}
