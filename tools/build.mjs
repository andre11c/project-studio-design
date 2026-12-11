import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(readFileSync(join(root, "site.config.json"), "utf8"));
const directions = JSON.parse(readFileSync(join(root, "content", "directions.json"), "utf8"));
const products = JSON.parse(readFileSync(join(root, "content", "products.json"), "utf8"));
const publications = JSON.parse(readFileSync(join(root, "content", "publications.json"), "utf8"));
const platforms = JSON.parse(readFileSync(join(root, "content", "platforms.json"), "utf8"));

const origin = String(config.origin || "").replace(/\/$/, "");
const email = "azzet.008.fuigma@gmail.com";
const studio = "https://studio-design.azzet-008-fuigma.workers.dev/";
const categories = [
  { id: "articles", title: "Статьи", text: "Законченные тексты о дизайне, интерфейсе и собственной работе проекта." },
  { id: "research", title: "Исследования", text: "Проверки, разборы и зафиксированные наблюдения." },
  { id: "education", title: "Образование", text: "Учебные материалы, которыми можно пользоваться отдельно от короткой заметки." },
  { id: "notes", title: "Заметки", text: "Короткие записи, если для них достаточно одной карточки." }
];

const nav = [
  ["/", "Главная"],
  ["/about/", "О проекте"],
  ["/directions/", "Направления"],
  ["/products/", "Продукты"],
  ["/publications/", "Публикации"],
  ["/studio-hash/", "Studio Hash"],
  ["/media/", "Медиа"],
  ["/contacts/", "Контакты"]
];

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function assertLink(href, label) {
  if (!href) return;
  let url;
  try {
    url = new URL(href);
  } catch {
    throw new Error(`Некорректная ссылка у «${label}»: ${href}`);
  }
  if (!["http:", "https:", "mailto:"].includes(url.protocol)) {
    throw new Error(`Недопустимый протокол у «${label}»: ${href}`);
  }
  if (/example\.com|localhost|127\.0\.0\.1/i.test(url.hostname)) {
    throw new Error(`Ссылка-заглушка у «${label}»: ${href}`);
  }
}

platforms.forEach((item) => assertLink(item.href, item.name));
products.forEach((item) => assertLink(item.href, item.name));
assertLink(`mailto:${email}`, "почта");
assertLink(studio, "Studio Design");

const mark = readFileSync(join(root, "assets", "brand", "mark.svg"), "utf8")
  .replace(/fill="#1E1E1E"/i, 'fill="currentColor"')
  .replace("<svg ", '<svg class="brand__mark" aria-hidden="true" ');

function abs(path) {
  return origin ? origin + path : path;
}

function index(n) {
  return String(n).padStart(2, "0");
}

function external(href, label) {
  const safe = esc(href);
  return `<a class="external" href="${safe}" target="_blank" rel="noopener noreferrer">${esc(label)}<span class="sr-only">, откроется в новой вкладке</span></a>`;
}

function crumbs(items) {
  const parts = items.map((item, i) => {
    if (i === items.length - 1) return `<span aria-current="page">${esc(item[1])}</span>`;
    return `<a href="${esc(item[0])}">${esc(item[1])}</a>`;
  });
  return `<nav class="crumbs" aria-label="Навигационная цепочка">${parts.join('<span aria-hidden="true">/</span>')}</nav>`;
}

function layout({ path, title, description, crumb, body, current }) {
  const canonical = abs(path);
  const navHtml = nav.map(([href, label]) => {
    const active = current === href || (href !== "/" && current.startsWith(href));
    return `<a href="${href}"${active ? ' aria-current="page"' : ""}>${esc(label)}</a>`;
  }).join("");
  const image = abs("/assets/og.png");
  const graph = `${origin ? `<meta property="og:url" content="${esc(canonical)}">` : ""}
  <meta property="og:image" content="${esc(image)}">
  <meta property="og:image:alt" content="Project Studio Design">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">`;
  const jsonLd = path === "/"
    ? `<script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Project Studio Design",
      description,
      inLanguage: "ru",
      ...(origin ? { url: origin + "/" } : {})
    })}</script>`
    : "";

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${esc(canonical)}">
  <meta name="theme-color" content="#f7f8fa">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="ru_RU">
  <meta property="og:site_name" content="Project Studio Design">
  ${graph}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${esc(abs("/assets/og.png"))}">
  <link rel="icon" href="/assets/brand/mark.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/css/site.css">
  <script>
    (function () {
      document.documentElement.classList.add("js");
      try {
        if (localStorage.getItem("psd-theme") === "dark") {
          document.documentElement.setAttribute("data-theme", "dark");
        }
      } catch (error) {}
    })();
  </script>
  ${jsonLd}
</head>
<body>
  <a class="skip" href="#content">К содержанию</a>
  <header class="header">
    <div class="wrap header__bar">
      <a class="brand" href="/" aria-label="Project Studio Design — на главную">
        ${mark}
        <span>
          <span class="brand__name">Project Studio Design</span>
          <span class="brand__meta">Independent project</span>
        </span>
      </a>
      <nav class="nav" id="site-nav" data-nav aria-label="Основная навигация">
        ${navHtml}
      </nav>
      <div class="header__tools">
        <button type="button" class="tool-btn" data-theme-toggle aria-pressed="false">Тёмная</button>
        <button type="button" class="tool-btn menu-btn" data-menu aria-expanded="false" aria-controls="site-nav">Меню</button>
      </div>
    </div>
  </header>
  <main id="content">
    ${crumb ? `<div class="wrap crumb-wrap">${crumb}</div>` : ""}
    ${body}
  </main>
  <footer class="footer">
    <div class="wrap footer__grid">
      <div>
        <strong>Project Studio Design</strong>
        <p>Независимый проект о дизайне, технологиях и знаниях.</p>
      </div>
      <div>
        <strong>Разделы</strong>
        <ul>
          ${nav.slice(1).map(([href, label]) => `<li><a href="${href}">${esc(label)}</a></li>`).join("")}
        </ul>
      </div>
      <div>
        <strong>Связь</strong>
        <ul>
          <li><a href="mailto:${email}">${email}</a></li>
          <li>${external(studio, "Сайт Studio Design")}</li>
          <li><a href="/media/">Официальные площадки</a></li>
        </ul>
      </div>
    </div>
  </footer>
  <script src="/js/site.js"></script>
</body>
</html>
`;
}

function write(path, html) {
  const file = path === "/" ? join(root, "index.html") : join(root, path.slice(1), "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

const field = `<figure class="field" aria-hidden="true">
  <svg viewBox="0 0 640 520" xmlns="http://www.w3.org/2000/svg">
    <rect x="48" y="48" width="250" height="250" fill="none" stroke="currentColor" stroke-width="2"/>
    <rect x="48" y="336" width="168" height="18" fill="currentColor"/>
    <circle cx="470" cy="210" r="92" fill="var(--accent)"/>
    <circle cx="470" cy="210" r="128" fill="none" stroke="var(--accent)" stroke-width="1.5"/>
    <text x="48" y="36" fill="var(--muted)" font-size="13">FIELD / 01</text>
    <text x="430" y="36" fill="var(--muted)" font-size="13">PSD</text>
    <text x="48" y="500" fill="var(--muted)" font-size="13">DESIGN · TECHNOLOGY · KNOWLEDGE</text>
  </svg>
</figure>`;

const directionItems = directions.map((item, i) => `<li>
  <a href="/directions/${item.slug}/">
    <span class="num">${index(i + 1)}</span>
    <span>
      <span class="index-list__title">${esc(item.title)}</span>
      <span class="index-list__text">${esc(item.summary)}</span>
    </span>
  </a>
</li>`).join("");

const productCards = products.map((item, i) => `<article class="card">
  <p class="meta"><span class="num">${index(i + 1)}</span><span>${esc(item.category)}</span></p>
  <h3>${esc(item.name)}</h3>
  <p class="status">${esc(item.status)}</p>
  <p>${esc(item.summary)}</p>
  ${item.href ? external(item.href, item.linkLabel || "Открыть") : `<p class="status">Публичной ссылки нет</p>`}
</article>`).join("");

function platformList() {
  return `<ul class="platforms">${platforms.map((item, i) => `<li class="platform"><a class="external" href="${esc(item.href)}" target="_blank" rel="noopener noreferrer"><span class="num">${index(i + 1)}</span><span>${esc(item.name)}<span class="sr-only">, откроется в новой вкладке</span></span></a></li>`).join("")}</ul>`;
}

const pages = [];

pages.push({
  path: "/",
  title: "Project Studio Design — независимый проект о дизайне, технологиях и знаниях",
  description: "Официальный сайт Project Studio Design: направления, собственные продукты, публикации и официальные площадки независимого проекта.",
  current: "/",
  body: `<section class="wrap hero">
    <div>
      <div class="rule" aria-hidden="true"></div>
      <p class="kicker">Independent Creative &amp; Technology Project</p>
      <h1>Project Studio Design</h1>
      <p class="lede">Независимый проект о дизайне, технологиях и знаниях.</p>
      <p class="prose" style="margin-top:1.25rem">Проект собирает собственные направления, инструменты и будущие публикации в одну публичную систему. Это не сайт агентства и не каталог заказных работ.</p>
      <div class="actions">
        <a class="btn" href="/about/">О проекте</a>
        <a class="btn btn--quiet" href="/directions/">Направления →</a>
      </div>
    </div>
    ${field}
  </section>
  <section class="block band" aria-labelledby="concept-title">
    <div class="wrap">
      <div class="section-head">
        <p class="kicker">01 — Концепция</p>
        <h2 id="concept-title">Одна система для дизайна, технологий и знаний</h2>
      </div>
      <div class="stack">
        <p class="prose">Дизайн задаёт форму материалов. Технологии проверяют, можно ли эту форму собрать и использовать. Знания фиксируют то, что уже понято, чтобы к этому можно было вернуться.</p>
        <p class="prose">Рядом работает сайт ${external(studio, "Studio Design")}. У него другая задача: он показывает направления и демонстрационные концепции. Этот сайт описывает сам проект, его продукты и публичные площадки. Визуальный язык у них общий.</p>
      </div>
    </div>
  </section>
  <section class="block" aria-labelledby="directions-title">
    <div class="wrap">
      <div class="section-head">
        <p class="kicker">02 — Направления</p>
        <h2 id="directions-title">Шесть направлений</h2>
        <p>У каждого направления своя страница: что входит в работу и как проект к ней подходит.</p>
      </div>
      <ol class="index-list">${directionItems}</ol>
    </div>
  </section>
  <section class="block band" aria-labelledby="products-title">
    <div class="wrap">
      <div class="section-head">
        <p class="kicker">03 — Продукты</p>
        <h2 id="products-title">Собственные разработки</h2>
        <p>В каталоге только то, что уже существует. Статус написан так, как есть: рабочая версия, исследование или черновик.</p>
      </div>
      <div class="cards">${productCards}</div>
    </div>
  </section>
  <section class="block" aria-labelledby="publications-title">
    <div class="wrap">
      <div class="section-head">
        <p class="kicker">04 — Публикации</p>
        <h2 id="publications-title">Материалы проекта</h2>
        <p>Раздел готов для статей, исследований, учебных материалов и заметок. Сейчас опубликованных текстов нет: карточка не ведёт на страницу, которой ещё нет.</p>
      </div>
      <p><a class="text-link" href="/publications/">Открыть раздел публикаций</a></p>
    </div>
  </section>
  <section class="block band" aria-labelledby="media-title">
    <div class="wrap">
      <div class="section-head">
        <p class="kicker">05 — Площадки</p>
        <h2 id="media-title">Официальные площадки</h2>
        <p>Ссылки ведут на внешние страницы и открываются в новой вкладке.</p>
      </div>
      ${platformList()}
    </div>
  </section>`
});

pages.push({
  path: "/about/",
  title: "О проекте — Project Studio Design",
  description: "Что такое Project Studio Design, почему проект описан как независимый, и к чему он идёт вдолгую.",
  current: "/about/",
  crumb: crumbs([["/", "Главная"], ["/about/", "О проекте"]]),
  body: `<header class="wrap page-hero">
    <p class="kicker">О проекте</p>
    <h1>Независимый проект, а не компания на сайте</h1>
    <p class="lede">Project Studio Design развивается как самостоятельная работа в дизайне, технологиях и знаниях.</p>
  </header>
  <section class="block band" aria-labelledby="what-title">
    <div class="wrap detail">
      <div>
        <h2 id="what-title">Что это</h2>
        <p>Project Studio Design — независимый проект. Он публикует собственные направления, инструменты и, по мере готовности, тексты. На сайте нет клиентского портфолио и нет описания вымышленной организации.</p>
      </div>
      <div>
        <h2>Почему проект независимый</h2>
        <p>Направления и инструменты выбираются внутри проекта. Сайт не продаёт услуги агентства и не собирает чужие заказы в витрину. Публичный масштаб соответствует тому, что уже сделано: несколько собственных разработок, открытые репозитории и площадки, на которых проект представлен.</p>
      </div>
      <div>
        <h2>Концепция</h2>
        <p>Дизайн, технологии и знания держатся вместе. Графика и интерфейс задают язык. Программы проверяют цвет, контраст и другие рабочие задачи. Тексты оставляют объяснение, к которому можно вернуться. Английская версия сайта может появиться позже; сейчас её нет, и перевод не подменяется заглушкой.</p>
      </div>
      <div>
        <h2>Долгое направление</h2>
        <p>Проект идёт к устойчивой собственной системе: визуальный язык, понятные инструменты и материалы, которые можно читать без рекламной оболочки. Ближайшая работа конкретная. Дописывать продукты, публиковать тексты только когда они готовы, держать сайт и площадки в одном описании.</p>
      </div>
    </div>
  </section>
  <section class="block" aria-labelledby="principles-title">
    <div class="wrap">
      <div class="section-head">
        <p class="kicker">Принципы</p>
        <h2 id="principles-title">Как устроена работа</h2>
      </div>
      <ol class="principles">
        <li><span class="num">01</span><p>Писать только то, что можно проверить: версию, статус, ссылку.</p></li>
        <li><span class="num">02</span><p>Не изображать проект агентством, большой командой или зарегистрированной компанией.</p></li>
        <li><span class="num">03</span><p>Сначала структура и смысл, затем оформление.</p></li>
        <li><span class="num">04</span><p>Интерфейсы остаются читаемыми с клавиатуры и с достаточным контрастом.</p></li>
        <li><span class="num">05</span><p>Неготовая часть так и называется: исследование, черновик или ещё не опубликовано.</p></li>
      </ol>
    </div>
  </section>`
});

pages.push({
  path: "/directions/",
  title: "Направления — Project Studio Design",
  description: "Шесть направлений Project Studio Design: графический дизайн, UI/UX, цифровой дизайн, технологии, разработка и знания.",
  current: "/directions/",
  crumb: crumbs([["/", "Главная"], ["/directions/", "Направления"]]),
  body: `<header class="wrap page-hero">
    <p class="kicker">Направления</p>
    <h1>Шесть рабочих направлений</h1>
    <p class="lede">Каждое направление описано отдельно: задачи и подход, без общего списка услуг.</p>
  </header>
  <section class="block band">
    <div class="wrap">
      <ol class="index-list">${directionItems}</ol>
    </div>
  </section>`
});

directions.forEach((item, i) => {
  const path = `/directions/${item.slug}/`;
  pages.push({
    path,
    title: `${item.title} — Project Studio Design`,
    description: item.summary,
    current: "/directions/",
    crumb: crumbs([["/", "Главная"], ["/directions/", "Направления"], [path, item.title]]),
    body: `<header class="wrap page-hero">
      <p class="kicker">${index(i + 1)} — Направление</p>
      <h1>${esc(item.title)}</h1>
      <p class="lede">${esc(item.summary)}</p>
    </header>
    <section class="block band">
      <div class="wrap detail">
        <div>
          <h2>Задачи</h2>
          <p>${esc(item.tasks)}</p>
        </div>
        <div>
          <h2>Подход</h2>
          <p>${esc(item.approach)}</p>
        </div>
      </div>
    </section>
    <section class="block">
      <div class="wrap">
        <p><a class="text-link" href="/directions/">Все направления</a></p>
      </div>
    </section>`
  });
});

pages.push({
  path: "/products/",
  title: "Продукты — Project Studio Design",
  description: "Собственные разработки Project Studio Design: Studio Color, исследовательская система Teny и черновик Statistic.",
  current: "/products/",
  crumb: crumbs([["/", "Главная"], ["/products/", "Продукты"]]),
  body: `<header class="wrap page-hero">
    <p class="kicker">Продукты</p>
    <h1>Каталог собственных разработок</h1>
    <p class="lede">Ссылка стоит только там, где есть публичный репозиторий. Черновик без адреса остаётся карточкой со статусом.</p>
  </header>
  <section class="block band">
    <div class="wrap">
      <div class="cards">${productCards}</div>
    </div>
  </section>`
});

function publicationCards() {
  if (!publications.length) {
    return `<div class="empty" role="status">
      <p>Опубликованных материалов пока нет.</p>
      <p>Когда текст будет готов, он появится здесь карточкой. Ссылок на несуществующие статьи на сайте нет.</p>
    </div>
    <div class="section-head" style="margin-top:2.5rem">
      <h2>Категории, которые уже предусмотрены</h2>
    </div>
    <ul class="principles">${categories.map((item, i) => `<li><span class="num">${index(i + 1)}</span><p><strong>${esc(item.title)}.</strong> ${esc(item.text)}</p></li>`).join("")}</ul>`;
  }
  const filters = `<div class="filters" data-filters role="group" aria-label="Категории публикаций">
    <button type="button" data-filter="all" aria-pressed="true">Все</button>
    ${categories.map((item) => `<button type="button" data-filter="${item.id}" aria-pressed="false">${esc(item.title)}</button>`).join("")}
  </div>`;
  const cards = publications.map((item) => {
    const category = categories.find((entry) => entry.id === item.category);
    const heading = item.slug ? `<h3><a href="/publications/${esc(item.slug)}/">${esc(item.title)}</a></h3>` : `<h3>${esc(item.title)}</h3>`;
    return `<article class="entry" data-category="${esc(item.category)}">
      <p class="meta"><span>${esc(category ? category.title : item.category)}</span><time datetime="${esc(item.date)}">${esc(item.date)}</time></p>
      ${heading}
      <p>${esc(item.summary)}</p>
    </article>`;
  }).join("");
  return `${filters}<div class="entries">${cards}</div>`;
}

pages.push({
  path: "/publications/",
  title: "Публикации — Project Studio Design",
  description: "Раздел статей, исследований, учебных материалов и заметок Project Studio Design. Сейчас опубликованных текстов нет.",
  current: "/publications/",
  crumb: crumbs([["/", "Главная"], ["/publications/", "Публикации"]]),
  body: `<header class="wrap page-hero">
    <p class="kicker">Публикации</p>
    <h1>Статьи и материалы проекта</h1>
    <p class="lede">Раздел рассчитан на расширение. Пока в нём нет текстов, и это указано прямо.</p>
  </header>
  <section class="block band">
    <div class="wrap">
      ${publicationCards()}
    </div>
  </section>`
});

publications.forEach((item) => {
  if (!item.slug || !Array.isArray(item.paragraphs) || !item.paragraphs.length) return;
  const category = categories.find((entry) => entry.id === item.category);
  const path = `/publications/${item.slug}/`;
  pages.push({
    path,
    title: `${item.title} — Project Studio Design`,
    description: item.summary,
    current: "/publications/",
    crumb: crumbs([["/", "Главная"], ["/publications/", "Публикации"], [path, item.title]]),
    body: `<article class="wrap page-hero">
      <p class="kicker">${esc(category ? category.title : "")}</p>
      <h1>${esc(item.title)}</h1>
      <p class="meta"><time datetime="${esc(item.date)}">${esc(item.date)}</time></p>
      <div class="stack" style="margin-top:2rem">${item.paragraphs.map((paragraph) => `<p class="prose">${esc(paragraph)}</p>`).join("")}</div>
    </article>`
  });
});

pages.push({
  path: "/media/",
  title: "Медиа — официальные площадки Project Studio Design",
  description: "Официальные площадки Project Studio Design: Pinterest, VK, Telegram, Instagram, YouTube, Dzen, Rutube, Twitch и GitHub.",
  current: "/media/",
  crumb: crumbs([["/", "Главная"], ["/media/", "Медиа"]]),
  body: `<header class="wrap page-hero">
    <p class="kicker">Медиа</p>
    <h1>Официальные площадки</h1>
    <p class="lede">Адреса взяты с публичного сайта Studio Design и из репозиториев проекта. Другие ссылки не добавлены.</p>
  </header>
  <section class="block band">
    <div class="wrap">
      ${platformList()}
    </div>
  </section>`
});

pages.push({
  path: "/contacts/",
  title: "Контакты — Project Studio Design",
  description: "Официальная почта и площадки Project Studio Design. Телефон и форма отправки на сайте не публикуются.",
  current: "/contacts/",
  crumb: crumbs([["/", "Главная"], ["/contacts/", "Контакты"]]),
  body: `<header class="wrap page-hero">
    <p class="kicker">Контакты</p>
    <h1>Как связаться с проектом</h1>
    <p class="lede">На сайте есть почта и ссылки на площадки. Телефона, адреса и формы отправки нет.</p>
  </header>
  <section class="block band">
    <div class="wrap contact-grid">
      <div>
        <p class="kicker" style="margin-bottom:0.8rem">Почта</p>
        <a class="mail" href="mailto:${email}">${email}</a>
        <p class="prose" style="margin-top:1rem">Ссылка открывает почтовую программу. Письмо с сайта никуда не отправляется: отдельного обработчика нет.</p>
      </div>
      <div>
        <p class="kicker" style="margin-bottom:0.8rem">Смежный сайт</p>
        <p>${external(studio, "Studio Design")}</p>
        <p class="prose" style="margin-top:1rem">Это отдельный сайт той же визуальной системы. Он не заменяет страницы Project Studio Design.</p>
      </div>
    </div>
  </section>
  <section class="block">
    <div class="wrap">
      <div class="section-head">
        <h2>Площадки</h2>
      </div>
      ${platformList()}
    </div>
  </section>`
});

const paths = [];
pages.forEach((page) => {
  const html = layout(page);
  if (page.path === "/404.html") return;
  write(page.path, html);
  paths.push(page.path);
});

const notFound = layout({
  path: "/404.html",
  title: "Страница не найдена — Project Studio Design",
  description: "Такой страницы на сайте Project Studio Design нет.",
  current: "",
  body: `<header class="wrap page-hero">
    <p class="kicker">404</p>
    <h1>Страница не найдена</h1>
    <p class="lede">Такого адреса на сайте нет.</p>
    <div class="actions"><a class="btn" href="/">На главную</a></div>
  </header>`
});
writeFileSync(join(root, "404.html"), notFound);

const sitemapPaths = paths.filter((path) => path !== "/404.html");
const urlset = sitemapPaths.map((path) => `  <url><loc>${esc(abs(path))}</loc></url>`).join("\n");
writeFileSync(join(root, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlset}
</urlset>
`);

const robots = [
  "User-agent: *",
  "Allow: /",
  "Disallow: /admin/",
  "Disallow: /api/",
  "",
  origin
    ? `Sitemap: ${origin}/sitemap.xml`
    : "# Укажите origin в site.config.json и пересоберите сайт, чтобы добавить абсолютный Sitemap."
].join("\n") + "\n";
writeFileSync(join(root, "robots.txt"), robots);

console.log(`pages: ${paths.length}`);
console.log(`origin: ${origin || "(не задан, canonical относительный)"}`);
