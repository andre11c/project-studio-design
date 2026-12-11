import { escapeHtml, renderBlocks } from "./guards.js";

const studio = "https://studio-design.azzet-008-fuigma.workers.dev/";

function external(href, label) {
  return `<a class="external" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}<span class="sr-only">, откроется в новой вкладке</span></a>`;
}

function number(value) {
  return String(value).padStart(2, "0");
}

function crumbs(items) {
  return `<div class="wrap crumb-wrap"><nav class="crumbs" aria-label="Навигационная цепочка">${items.map((item, index) => index === items.length - 1 ? `<span aria-current="page">${escapeHtml(item[1])}</span>` : `<a href="${escapeHtml(item[0])}">${escapeHtml(item[1])}</a>`).join('<span aria-hidden="true">/</span>')}</nav></div>`;
}

function publishedByRecency(state) {
  return state.publications
    .filter((item) => item.status === "published")
    .slice()
    .sort((a, b) => {
      const tb = Date.parse(b.date) || 0;
      const ta = Date.parse(a.date) || 0;
      if (tb !== ta) return tb - ta;
      return (Number(b.position) || 0) - (Number(a.position) || 0);
    });
}

const MONTHS_RU = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

function formatPubDate(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return raw;
  const date = new Date(parsed);
  return `${date.getUTCDate()} ${MONTHS_RU[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function relatedPublications(state, item) {
  return publishedByRecency(state)
    .filter((entry) => entry.id !== item.id && entry.slug !== item.slug)
    .filter((entry) => !item.category || entry.category === item.category)
    .slice(0, 3);
}

function sectionMap() {
  const items = [
    ["/about/", "О проекте", "Что это за проект и по каким правилам он описан."],
    ["/directions/", "Направления", "Шесть рабочих направлений, у каждого своя страница."],
    ["/products/", "Продукты", "Studio Color, Teny и черновик Statistic — со статусами как есть."],
    ["/publications/", "Публикации", "Статьи и заметки. Если лента пустая, текста ещё нет."],
    ["/media/", "Медиа", "Официальные внешние площадки проекта."],
    ["/contacts/", "Контакты", "Почта и площадки. Формы отправки на сайте нет."],
    ["/studio-hash/", "Studio Hash Clicker", "Каталог кликера на сайте: баланс, мощность клика и одно улучшение."]
  ];
  return `<ol class="index-list">${items.map((item, index) => `<li><a href="${item[0]}"><span class="num">${number(index + 1)}</span><span><span class="index-list__title">${item[1]}</span><span class="index-list__text">${item[2]}</span></span></a></li>`).join("")}</ol>`;
}

function publicationCards(state, items) {
  return items.map((entry) => {
    const category = state.categories.find((row) => row.id === entry.category);
    return `<article class="entry"><p class="meta"><span>${escapeHtml(category ? category.title : entry.category)}</span><time datetime="${escapeHtml(entry.date)}">${escapeHtml(formatPubDate(entry.date))}</time></p><h3><a href="/publications/${escapeHtml(entry.slug)}/">${escapeHtml(entry.title)}</a></h3><p>${escapeHtml(entry.summary)}</p></article>`;
  }).join("");
}

export function homeMain(state) {
  const page = state.pages.home;
  const directions = state.directions.filter((item) => item.status !== "hidden");
  const products = state.products.filter((item) => item.visibility !== "hidden" && item.status !== "hidden");
  const platforms = state.platforms.filter((item) => item.status !== "hidden");
  return `<section class="wrap hero">
    <div>
      <div class="rule" aria-hidden="true"></div>
      <p class="kicker">Independent Creative &amp; Technology Project</p>
      <h1>Project Studio Design</h1>
      <p class="lede">${escapeHtml(page.lede)}</p>
      <p class="prose prose--follow">${escapeHtml(page.intro)}</p>
      <div class="actions">
        <a class="btn" href="/about/">О проекте</a>
        <a class="btn btn--quiet" href="/studio-hash/">Studio Hash Clicker</a>
        <a class="btn btn--quiet" href="/directions/">Направления →</a>
      </div>
    </div>
    <figure class="field" aria-hidden="true"><svg viewBox="0 0 640 520" xmlns="http://www.w3.org/2000/svg"><rect x="48" y="48" width="250" height="250" fill="none" stroke="currentColor" stroke-width="2"/><rect x="48" y="336" width="168" height="18" fill="currentColor"/><circle cx="470" cy="210" r="92" fill="var(--accent)"/><circle cx="470" cy="210" r="128" fill="none" stroke="var(--accent)" stroke-width="1.5"/><text x="48" y="36" fill="var(--muted)" font-size="13">FIELD / 01</text><text x="430" y="36" fill="var(--muted)" font-size="13">PSD</text><text x="48" y="500" fill="var(--muted)" font-size="13">DESIGN · TECHNOLOGY · KNOWLEDGE</text></svg></figure>
  </section>
  <section class="block band"><div class="wrap"><div class="section-head"><p class="kicker">01 — Концепция</p><h2>${escapeHtml(page.conceptTitle)}</h2></div>
    <div class="stack">${page.concept.map((paragraph) => {
      const prefix = "Рядом работает сайт Studio Design.";
      if (paragraph.startsWith(prefix)) {
        return `<p class="prose">Рядом работает сайт ${external(studio, "Studio Design")}. ${escapeHtml(paragraph.slice(prefix.length).trim())}</p>`;
      }
      return `<p class="prose">${escapeHtml(paragraph)}</p>`;
    }).join("")}</div>
  </div></section>
  <section class="block"><div class="wrap"><div class="section-head"><p class="kicker">02 — Направления</p><h2>${escapeHtml(page.directionsTitle)}</h2><p>${escapeHtml(page.directionsNote)}</p></div>
    <ol class="index-list">${directions.map((item, index) => `<li><a href="/directions/${escapeHtml(item.slug)}/"><span class="num">${number(index + 1)}</span><span><span class="index-list__title">${escapeHtml(item.title)}</span><span class="index-list__text">${escapeHtml(item.summary)}</span></span></a></li>`).join("")}</ol>
  </div></section>
  <section class="block band"><div class="wrap"><div class="section-head"><p class="kicker">03 — Продукты</p><h2>${escapeHtml(page.productsTitle)}</h2><p>${escapeHtml(page.productsNote)}</p></div>
    <div class="cards">${products.map((item, index) => `<article class="card"><p class="meta"><span class="num">${number(index + 1)}</span><span>${escapeHtml(item.category)}</span></p><h3>${escapeHtml(item.name)}</h3><p class="status">${escapeHtml(item.status)}</p><p>${escapeHtml(item.summary)}</p>${item.href ? external(item.href, item.linkLabel || "Открыть") : `<p class="status">Публичной ссылки нет</p>`}</article>`).join("")}${clickerCard(products.length + 1)}</div>
  </div></section>
  <section class="block"><div class="wrap"><div class="section-head"><p class="kicker">04 — Публикации</p><h2>${escapeHtml(page.publicationsTitle)}</h2><p>${escapeHtml((() => {
    const latest = publishedByRecency(state).slice(0, 3);
    return latest.length ? "Последние материалы, которые уже опубликованы." : page.publicationsNote;
  })())}</p></div>${(() => {
    const latest = publishedByRecency(state).slice(0, 3);
    if (!latest.length) {
      return `<p><a class="text-link" href="/publications/">Открыть раздел публикаций</a></p>`;
    }
    return `<div class="entries entries--compact">${publicationCards(state, latest)}</div><p class="follow"><a class="text-link" href="/publications/">Все публикации</a></p>`;
  })()}</div></section>
  <section class="block band"><div class="wrap"><div class="section-head"><p class="kicker">05 — Площадки</p><h2>${escapeHtml(page.mediaTitle)}</h2><p>${escapeHtml(page.mediaNote)}</p></div>${platformList(platforms)}</div></section>
  <section class="block"><div class="wrap"><div class="section-head"><p class="kicker">06 — Разделы</p><h2>Где что находится</h2><p>Отдельного раздела документации на сайте нет: описание проекта, направления, продукты и тексты лежат на этих страницах.</p></div>${sectionMap()}</div></section>
  <section class="block band"><div class="wrap hash-note"><p class="kicker">Studio Hash Clicker</p><p class="hash-note__value" data-studio-hash-total>…</p><p>Общий баланс игровой единицы. Каталог кликера — отдельная страница, не блок внизу главной.</p><p><a class="text-link" href="/studio-hash/">Открыть каталог</a></p></div></section>`;
}

function clickerCard(index) {
  return `<article class="card"><p class="meta"><span class="num">${number(index)}</span><span>Игра на сайте</span></p><h3>Studio Hash Clicker</h3><p class="status">Каталог на сайте · игровая единица</p><p>Личный и общий баланс SH, мощность клика и покупка следующего уровня. SH не является деньгами или криптовалютой.</p><p><a class="text-link" href="/studio-hash/">Открыть каталог</a></p></article>`;
}

function platformList(platforms) {
  return `<ul class="platforms">${platforms.map((item, index) => `<li class="platform"><a class="external" href="${escapeHtml(item.href)}" target="_blank" rel="noopener noreferrer"><span class="num">${number(index + 1)}</span><span>${escapeHtml(item.name)}<span class="sr-only">, откроется в новой вкладке</span></span></a></li>`).join("")}</ul>`;
}

export function aboutMain(state) {
  const page = state.pages.about;
  return `${crumbs([["/", "Главная"], ["/about/", "О проекте"]])}
    <header class="wrap page-hero"><p class="kicker">О проекте</p><h1>${escapeHtml(page.title)}</h1><p class="lede">${escapeHtml(page.lede)}</p></header>
    <section class="block band"><div class="wrap detail">${page.sections.map((section, index) => `<div><h2${index === 0 ? ' id="what-title"' : ""}>${escapeHtml(section[0])}</h2><p>${escapeHtml(section[1])}</p></div>`).join("")}</div></section>
    <section class="block"><div class="wrap"><div class="section-head"><p class="kicker">Принципы</p><h2>Как устроена работа</h2></div><ol class="principles">${page.principles.map((item, index) => `<li><span class="num">${number(index + 1)}</span><p>${escapeHtml(item)}</p></li>`).join("")}</ol></div></section>
    <section class="block band"><div class="wrap"><div class="section-head"><h2>Где что находится</h2><p>Документация проекта — это эти страницы. Отдельного справочника, которого ещё нет, сайт не показывает.</p></div>${sectionMap()}</div></section>`;
}

export function directionsMain(state) {
  const page = state.pages.directions;
  const items = state.directions.filter((item) => item.status !== "hidden");
  return `${crumbs([["/", "Главная"], ["/directions/", "Направления"]])}
    <header class="wrap page-hero"><p class="kicker">Направления</p><h1>${escapeHtml(page.title)}</h1><p class="lede">${escapeHtml(page.lede)}</p></header>
    <section class="block band"><div class="wrap"><ol class="index-list">${items.map((item, index) => `<li><a href="/directions/${escapeHtml(item.slug)}/"><span class="num">${number(index + 1)}</span><span><span class="index-list__title">${escapeHtml(item.title)}</span><span class="index-list__text">${escapeHtml(item.summary)}</span></span></a></li>`).join("")}</ol></div></section>`;
}

export function directionMain(state, item, index) {
  return `${crumbs([["/", "Главная"], ["/directions/", "Направления"], [`/directions/${item.slug}/`, item.title]])}
    <header class="wrap page-hero"><p class="kicker">${number(index + 1)} — Направление</p><h1>${escapeHtml(item.title)}</h1><p class="lede">${escapeHtml(item.summary)}</p></header>
    <section class="block band"><div class="wrap detail"><div><h2>Задачи</h2><p>${escapeHtml(item.tasks)}</p></div><div><h2>Подход</h2><p>${escapeHtml(item.approach)}</p></div></div></section>
    <section class="block"><div class="wrap"><p class="prose">Дальше по сайту: <a href="/products/">продукты</a>, <a href="/publications/">публикации</a> и <a href="/directions/">все направления</a>.</p></div></section>`;
}

export function productsMain(state) {
  const page = state.pages.products;
  const items = state.products.filter((item) => item.visibility !== "hidden" && item.status !== "hidden");
  return `${crumbs([["/", "Главная"], ["/products/", "Продукты"]])}
    <header class="wrap page-hero"><p class="kicker">Продукты</p><h1>${escapeHtml(page.title)}</h1><p class="lede">${escapeHtml(page.lede)}</p></header>
    <section class="block band"><div class="wrap"><div class="cards">${items.map((item, index) => `<article class="card"><p class="meta"><span class="num">${number(index + 1)}</span><span>${escapeHtml(item.category)}</span></p><h3>${escapeHtml(item.name)}</h3><p class="status">${escapeHtml(item.status)}</p><p>${escapeHtml(item.summary)}</p>${item.href ? external(item.href, item.linkLabel || "Открыть") : `<p class="status">Публичной ссылки нет</p>`}</article>`).join("")}${clickerCard(items.length + 1)}</div><p class="follow"><a class="text-link" href="/directions/software-development/">Направление Software Development</a></p></div></section>`;
}

export function publicationsMain(state) {
  const page = state.pages.publications;
  const items = publishedByRecency(state);
  const list = items.length
    ? `<div class="pub-toolbar"><label class="pub-search">Поиск по материалам<input type="search" data-pub-search placeholder="Название или фрагмент описания" autocomplete="off"></label><div class="filters" data-filters role="group" aria-label="Категории публикаций"><button type="button" data-filter="all" aria-pressed="true">Все</button>${state.categories.map((category) => `<button type="button" data-filter="${escapeHtml(category.id)}" aria-pressed="false">${escapeHtml(category.title)}</button>`).join("")}</div></div><div class="entries" data-entries>${items.map((item) => {
      const category = state.categories.find((entry) => entry.id === item.category);
      return `<article class="entry" data-category="${escapeHtml(item.category)}" data-search="${escapeHtml(`${item.title} ${item.summary} ${category ? category.title : item.category}`.toLowerCase())}"><p class="meta"><span>${escapeHtml(category ? category.title : item.category)}</span><time datetime="${escapeHtml(item.date)}">${escapeHtml(formatPubDate(item.date))}</time></p><h3><a href="/publications/${escapeHtml(item.slug)}/">${escapeHtml(item.title)}</a></h3><p>${escapeHtml(item.summary)}</p></article>`;
    }).join("")}</div><p class="empty" data-pub-empty hidden role="status">По этому запросу ничего не найдено. Сбросьте поиск или выберите другую категорию.</p>`
    : `<div class="empty" role="status"><p>Опубликованных материалов пока нет.</p><p>Когда текст будет готов, он появится здесь карточкой. Ссылок на несуществующие статьи на сайте нет.</p></div><div class="section-head section-head--follow"><h2>Категории, которые уже предусмотрены</h2></div><ul class="principles">${state.categories.map((item, index) => `<li><span class="num">${number(index + 1)}</span><p><strong>${escapeHtml(item.title)}.</strong> ${escapeHtml(item.text)}</p></li>`).join("")}</ul>`;
  return `${crumbs([["/", "Главная"], ["/publications/", "Публикации"]])}
    <header class="wrap page-hero"><p class="kicker">Публикации</p><h1>${escapeHtml(page.title)}</h1><p class="lede">${escapeHtml(page.lede)}</p><p><a class="text-link" href="/feed.xml">RSS-лента</a></p></header>
    <section class="block band"><div class="wrap">${list}</div></section>`;
}

export function articleMain(state, item) {
  const category = state.categories.find((entry) => entry.id === item.category);
  const cover = item.coverKey ? `<figure class="cover"><img src="/media/${escapeHtml(item.coverKey)}" alt="${escapeHtml(item.title)}" decoding="async"></figure>` : "";
  const source = item.sourceUrl ? `<p>${external(item.sourceUrl, item.sourceName || "Оригинал")}</p>` : "";
  const related = relatedPublications(state, item);
  const relatedBlock = related.length
    ? `<section class="block"><div class="wrap"><div class="section-head"><p class="kicker">Ещё по теме</p><h2>${escapeHtml(category ? category.title : "Похожие материалы")}</h2></div><div class="entries entries--compact">${publicationCards(state, related)}</div><p class="follow"><a class="text-link" href="/publications/${item.category ? `?category=${escapeHtml(item.category)}` : ""}">Все публикации${category ? ` · ${escapeHtml(category.title)}` : ""}</a></p></div></section>`
    : `<section class="block"><div class="wrap"><p><a class="text-link" href="/publications/">Все публикации</a></p></div></section>`;
  const comments = item.id
    ? `<section class="block band" data-comments data-publication-id="${escapeHtml(item.id)}"><div class="wrap"><div class="section-head"><h2>Комментарии</h2><p class="lede">Без регистрации. Сообщения проходят модерацию.</p></div><div data-comments-list class="stack" role="status"><p class="notice">Загрузка комментариев…</p></div><form class="editor" data-comments-form><label class="sr-only" for="comment-website">Сайт</label><input class="hp" id="comment-website" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true"><input type="hidden" name="parentId" value="" data-comment-parent><p class="notice" data-reply-hint hidden></p><label>Имя<input name="authorName" type="text" maxlength="80" required autocomplete="name"></label><label>Комментарий<textarea name="body" rows="4" maxlength="2000" required></textarea></label><div class="actions"><button class="btn" type="submit">Отправить</button><button class="btn btn--quiet" type="button" data-reply-cancel hidden>Отменить ответ</button></div><p class="notice" data-comments-status hidden></p></form></div></section>`
    : "";
  return `${crumbs([["/", "Главная"], ["/publications/", "Публикации"], [`/publications/${item.slug}/`, item.title]])}
    <article class="wrap page-hero"><p class="kicker">${escapeHtml(category ? category.title : "Публикация")}</p><h1>${escapeHtml(item.title)}</h1><p class="meta"><time datetime="${escapeHtml(item.date)}">${escapeHtml(formatPubDate(item.date))}</time>${item.author ? `<span>${escapeHtml(item.author)}</span>` : ""}</p>${cover}<div class="stack stack--article">${renderBlocks(item.blocks)}</div>${source}</article>${relatedBlock}${comments}`;
}

export function mediaMain(state) {
  const page = state.pages.media;
  return `${crumbs([["/", "Главная"], ["/media/", "Медиа"]])}
    <header class="wrap page-hero"><p class="kicker">Медиа</p><h1>${escapeHtml(page.title)}</h1><p class="lede">${escapeHtml(page.lede)}</p></header>
    <section class="block band"><div class="wrap">${platformList(state.platforms.filter((item) => item.status !== "hidden"))}</div></section>`;
}

export function contactsMain(state) {
  const page = state.pages.contacts;
  return `${crumbs([["/", "Главная"], ["/contacts/", "Контакты"]])}
    <header class="wrap page-hero"><p class="kicker">Контакты</p><h1>${escapeHtml(page.title)}</h1><p class="lede">${escapeHtml(page.lede)}</p></header>
    <section class="block band"><div class="wrap contact-grid"><div><p class="kicker kicker--tight">Почта</p><a class="mail" href="mailto:${escapeHtml(page.email)}">${escapeHtml(page.email)}</a><p class="prose prose--follow">${escapeHtml(page.note)}</p></div><div><p class="kicker kicker--tight">Смежный сайт</p><p>${external(studio, "Studio Design")}</p><p class="prose prose--follow">Это отдельный сайт той же визуальной системы. Он не заменяет страницы Project Studio Design.</p></div></div></section>
    <section class="block"><div class="wrap"><div class="section-head"><h2>Площадки</h2></div>${platformList(state.platforms.filter((item) => item.status !== "hidden"))}</div></section>`;
}

export function plans(state) {
  const visibleDirections = state.directions.filter((item) => item.status !== "hidden");
  const published = publishedByRecency(state);
  return [
    { path: "/", shell: "/", title: "Project Studio Design — независимый проект о дизайне, технологиях и знаниях", description: "Официальный сайт Project Studio Design: направления, собственные продукты, публикации и официальные площадки независимого проекта.", main: homeMain(state), current: "/", feed: true, jsonLd: { "@context": "https://schema.org", "@type": "WebSite", name: "Project Studio Design", description: "Официальный сайт независимого проекта о дизайне, технологиях и знаниях.", inLanguage: "ru", publisher: { "@type": "Organization", name: "Project Studio Design" } } },
    { path: "/about/", shell: "/about/", title: "О проекте — Project Studio Design", description: state.pages.about.lede, main: aboutMain(state), current: "/about/" },
    { path: "/directions/", shell: "/directions/", title: "Направления — Project Studio Design", description: state.pages.directions.lede, main: directionsMain(state), current: "/directions/" },
    ...visibleDirections.map((item, index) => ({ path: `/directions/${item.slug}/`, shell: "/directions/graphic-design/", title: `${item.title} — Project Studio Design`, description: item.summary, main: directionMain(state, item, index), current: "/directions/" })),
    { path: "/products/", shell: "/products/", title: "Продукты — Project Studio Design", description: state.pages.products.lede, main: productsMain(state), current: "/products/" },
    { path: "/publications/", shell: "/publications/", title: "Публикации — Project Studio Design", description: published.length ? `${state.pages.publications.lede} Сейчас доступно материалов: ${published.length}.` : state.pages.publications.lede, main: publicationsMain(state), current: "/publications/", feed: true },
    ...published.map((item) => {
      const category = state.categories.find((entry) => entry.id === item.category);
      return {
        path: `/publications/${item.slug}/`,
        shell: "/publications/",
        title: `${item.title} — Project Studio Design`,
        description: item.summary,
        main: articleMain(state, item),
        current: "/publications/",
        ogType: "article",
        ogImage: item.coverKey ? `/media/${item.coverKey}` : "",
        ogImageAlt: item.title,
        jsonLd: {
          "@context": "https://schema.org",
          "@type": "Article",
          headline: item.title,
          description: item.summary,
          datePublished: item.date,
          author: item.author ? { "@type": "Person", name: item.author } : { "@type": "Organization", name: "Project Studio Design" },
          publisher: { "@type": "Organization", name: "Project Studio Design" },
          articleSection: category ? category.title : item.category,
          mainEntityOfPage: `/publications/${item.slug}/`,
          ...(item.coverKey ? { image: [`/media/${item.coverKey}`] } : {})
        }
      };
    }),
    { path: "/media/", shell: "/media/", title: "Медиа — официальные площадки Project Studio Design", description: state.pages.media.lede, main: mediaMain(state), current: "/media/" },
    { path: "/contacts/", shell: "/contacts/", title: "Контакты — Project Studio Design", description: state.pages.contacts.lede, main: contactsMain(state), current: "/contacts/" }
  ];
}
