(function () {
  "use strict";

  var state = null;
  var tab = "overview";
  var panel = document.querySelector("#panel");
  var loginPanel = document.querySelector("#login-panel");
  var workspace = document.querySelector("#workspace");
  var loginError = document.querySelector("#login-error");
  var logoutButton = document.querySelector("#logout");
  var draft = emptyPublication();
  var listQuery = "";
  var listStatus = "all";

  var BLOCK_LABELS = {
    heading: "Подзаголовок",
    paragraph: "Абзац",
    list: "Список",
    quote: "Цитата",
    link: "Ссылка",
    image: "Изображение",
    divider: "Разделитель"
  };

  function emptyPublication() {
    return { title: "", summary: "", slug: "", category: "articles", date: "", author: "", sourceName: "", sourceUrl: "", externalId: "", coverKey: "", status: "draft", blocks: [] };
  }

  function api(path, options) {
    var init = options || {};
    init.credentials = "same-origin";
    init.headers = init.headers || {};
    if (init.method && init.method !== "GET") init.headers["X-PSD-Request"] = "1";
    if (init.json) {
      init.method = init.method || "POST";
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(init.json);
    }
    return fetch(path, init).then(function (response) {
      var type = response.headers.get("content-type") || "";
      var read = type.indexOf("application/json") >= 0 ? response.json() : response.text();
      return read.then(function (body) {
        if (response.status === 401 && path !== "/api/login" && path !== "/api/session") {
          showLogin();
          throw new Error((body && body.error) || "Нужна авторизация");
        }
        if (!response.ok) throw new Error((body && body.error) || "Операция не выполнена");
        return body;
      });
    });
  }

  function field(label, value, key, multiline) {
    return '<label><span class="field-label">' + escapeText(label) + "</span>" + (multiline
      ? '<textarea data-key="' + key + '" rows="4">' + escapeText(value || "") + "</textarea>"
      : '<input data-key="' + key + '" value="' + escapeAttr(value || "") + '">') + "</label>";
  }

  function switchTab(next) {
    tab = next;
    document.querySelectorAll("[data-tab]").forEach(function (item) {
      item.setAttribute("aria-pressed", item.getAttribute("data-tab") === next ? "true" : "false");
    });
    render();
  }

  function publicationLabel(publicationId) {
    var found = (state.publications || []).find(function (item) { return item.id === publicationId; });
    if (!found) return { title: publicationId || "Неизвестная публикация", slug: "", href: "" };
    return {
      title: found.title || publicationId,
      slug: found.slug || "",
      href: found.slug ? "/publications/" + found.slug + "/" : ""
    };
  }

  function coverControls(coverKey) {
    var key = coverKey || "";
    var preview = key
      ? '<figure class="media-preview"><img src="/media/' + escapeAttr(key) + '" alt=""><figcaption>Текущая обложка</figcaption></figure>'
      : '<p class="notice">Обложка не задана. Загрузите файл ниже или вставьте ключ из раздела «Медиа».</p>';
    return '<div class="cover-controls" data-cover-controls>'
      + field("Ключ обложки", key, "coverKey")
      + preview
      + '<label>Загрузить обложку<input type="file" accept="image/png,image/jpeg,image/webp" data-cover-upload></label>'
      + (key ? '<div class="admin-actions"><button type="button" data-clear-cover>Убрать обложку</button></div>' : "")
      + "</div>";
  }

  function bindCoverControls(root) {
    var box = root.querySelector("[data-cover-controls]");
    if (!box) return;
    var upload = box.querySelector("[data-cover-upload]");
    if (upload) {
      upload.addEventListener("change", function () {
        if (!upload.files || !upload.files[0]) return;
        syncDraftFromForm();
        var data = new FormData();
        data.append("file", upload.files[0]);
        api("/api/media", { method: "POST", body: data, headers: {} }).then(function (result) {
          draft.coverKey = result.id;
          renderPublications();
          showSuccess("Обложка загружена и подставлена в черновик.");
        }).catch(showError);
      });
    }
    var clear = box.querySelector("[data-clear-cover]");
    if (clear) {
      clear.addEventListener("click", function () {
        syncDraftFromForm();
        draft.coverKey = "";
        renderPublications();
        showSuccess("Обложка убрана из черновика.");
      });
    }
  }

  function mediaResultCard(id) {
    return '<article class="admin-card media-result" data-media-id="' + escapeAttr(id) + '">'
      + '<figure class="media-preview"><img src="/media/' + escapeAttr(id) + '" alt=""></figure>'
      + '<p class="status">Ключ: <code>' + escapeText(id) + "</code></p>"
      + '<div class="admin-actions">'
      + '<button type="button" data-media-cover>В обложку черновика</button>'
      + '<button type="button" data-media-block>Блок изображения</button>'
      + '<button type="button" data-media-copy>Скопировать ключ</button>'
      + "</div></article>";
  }

  function bindMediaResult(root) {
    var card = root.querySelector(".media-result");
    if (!card) return;
    var id = card.getAttribute("data-media-id");
    var coverBtn = card.querySelector("[data-media-cover]");
    if (coverBtn) {
      coverBtn.addEventListener("click", function () {
        draft.coverKey = id;
        switchTab("publications");
        showSuccess("Ключ обложки подставлен. Сохраните публикацию.");
      });
    }
    var blockBtn = card.querySelector("[data-media-block]");
    if (blockBtn) {
      blockBtn.addEventListener("click", function () {
        draft.blocks = (draft.blocks || []).concat([{ type: "image", key: id, src: "", alt: "" }]);
        switchTab("publications");
        showSuccess("Блок изображения добавлен в черновик. Сохраните публикацию.");
      });
    }
    var copyBtn = card.querySelector("[data-media-copy]");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(id).then(function () {
            showSuccess("Ключ скопирован.");
          }).catch(function () {
            showSuccess(id);
          });
        } else {
          showSuccess(id);
        }
      });
    }
  }

  function escapeText(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function escapeAttr(value) {
    return escapeText(value).replace(/"/g, "&quot;");
  }

  function read(form) {
    var data = {};
    form.querySelectorAll("[data-key]").forEach(function (input) { data[input.getAttribute("data-key")] = input.value; });
    return data;
  }

  function clearFlash() {
    if (!panel) return;
    panel.querySelectorAll("p.error, p.success").forEach(function (node) { node.remove(); });
  }

  function showError(error) {
    if (!panel || panel.hidden || !workspace || workspace.hidden) {
      showLoginError(error.message);
      return;
    }
    clearFlash();
    panel.insertAdjacentHTML("afterbegin", '<p class="error" role="alert">' + escapeText(error.message) + "</p>");
  }

  function showSuccess(message) {
    if (!panel || panel.hidden || !workspace || workspace.hidden) return;
    clearFlash();
    panel.insertAdjacentHTML("afterbegin", '<p class="success" role="status">' + escapeText(message) + "</p>");
  }

  function showLoginError(message) {
    loginError.hidden = false;
    loginError.textContent = message || "Неверный пароль или вход временно недоступен.";
  }

  function showLogin() {
    state = null;
    document.querySelector("#admin-email").textContent = "";
    logoutButton.hidden = true;
    workspace.hidden = true;
    loginPanel.hidden = false;
    if (panel) panel.innerHTML = "";
  }

  function showWorkspace(label) {
    loginPanel.hidden = true;
    loginError.hidden = true;
    loginError.textContent = "";
    workspace.hidden = false;
    logoutButton.hidden = false;
    document.querySelector("#admin-email").textContent = label || "Администратор";
  }

  function render() {
    if (tab === "overview") {
      renderOverview();
      return;
    }
    if (tab === "pages") return renderPages();
    if (tab === "directions") return renderDirections();
    if (tab === "products") return renderProducts();
    if (tab === "platforms") return renderPlatforms();
    if (tab === "publications") return renderPublications();
    if (tab === "categories") return renderCategories();
    if (tab === "stats") return renderStats();
    if (tab === "comments") {
      renderComments().catch(showError);
      return;
    }
    if (tab === "media") return renderMedia();
  }

  function renderOverview() {
    var pubs = state.publications || [];
    var drafts = pubs.filter(function (item) { return item.status !== "published"; }).length;
    var published = pubs.filter(function (item) { return item.status === "published"; }).length;
    var directions = (state.directions || []).filter(function (item) { return item.status !== "hidden"; }).length;
    var products = (state.products || []).filter(function (item) { return item.visibility !== "hidden" && item.status !== "hidden"; }).length;
    var platforms = (state.platforms || []).filter(function (item) { return item.status !== "hidden"; }).length;
    panel.innerHTML = '<p class="notice">Публичная страница обновляется после сохранения при подключённой D1. До первого сохранения сайт остаётся статическим shell.</p>'
      + '<div class="overview-grid">'
      + '<article class="admin-card"><h3>Публикации</h3><p class="status">' + published + " опубликовано · " + drafts + " черновиков</p>"
      + '<div class="admin-actions"><button type="button" data-go-tab="publications">Открыть публикации</button></div></article>'
      + '<article class="admin-card"><h3>Комментарии</h3><p class="status" data-pending-comments>Загрузка очереди…</p>'
      + '<div class="admin-actions"><button type="button" data-go-tab="comments">Модерация</button></div></article>'
      + '<article class="admin-card"><h3>Каталог</h3><p class="status">Направлений: ' + directions + " · продуктов: " + products + " · площадок: " + platforms + "</p>"
      + '<div class="admin-actions"><button type="button" data-go-tab="media">Медиа</button><button type="button" data-go-tab="stats">Статистика</button></div></article>'
      + "</div>";
    panel.querySelectorAll("[data-go-tab]").forEach(function (button) {
      button.addEventListener("click", function () {
        switchTab(button.getAttribute("data-go-tab"));
      });
    });
    api("/api/comments?status=pending").then(function (result) {
      var pending = (result.comments || []).length;
      var node = panel.querySelector("[data-pending-comments]");
      if (!node) return;
      node.textContent = pending ? (pending + " на модерации") : "Очередь пуста";
    }).catch(function () {
      var node = panel.querySelector("[data-pending-comments]");
      if (node) node.textContent = "Очередь временно недоступна";
    });
  }

  function renderPages() {
    var home = state.pages.home;
    var about = state.pages.about;
    var contacts = state.pages.contacts;
    var sections = about.sections.map(function (section, index) {
      return field("Раздел " + (index + 1) + ", заголовок", section[0], "sectionTitle" + index) + field("Раздел " + (index + 1) + ", текст", section[1], "sectionText" + index, true);
    }).join("");
    panel.innerHTML = '<form class="editor" data-page="home"><h2>Главная</h2>' + field("Лид", home.lede, "lede", true) + field("Вступление", home.intro, "intro", true) + field("Заголовок концепции", home.conceptTitle, "conceptTitle") + field("Абзац концепции 1", home.concept[0], "concept0", true) + field("Абзац концепции 2", home.concept[1], "concept1", true) + '<div class="admin-actions"><button type="submit">Сохранить главную</button></div></form>'
      + '<form class="editor" data-page="about"><h2>О проекте</h2>' + field("Заголовок", about.title, "title") + field("Лид", about.lede, "lede", true) + sections + '<div class="admin-actions"><button type="submit">Сохранить страницу</button></div></form>'
      + pageIntro("directions", "Направления", state.pages.directions)
      + pageIntro("products", "Продукты", state.pages.products)
      + pageIntro("publications", "Публикации", state.pages.publications)
      + pageIntro("media", "Медиа", state.pages.media)
      + '<form class="editor" data-page="contacts"><h2>Контакты</h2>' + field("Заголовок", contacts.title, "title") + field("Лид", contacts.lede, "lede", true) + field("Почта", contacts.email, "email") + field("Пояснение", contacts.note, "note", true) + '<div class="admin-actions"><button type="submit">Сохранить контакты</button></div></form>';
    panel.querySelectorAll("form").forEach(function (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var id = form.getAttribute("data-page");
        var data = read(form);
        var body = Object.assign({}, state.pages[id], data);
        if (id === "home") body.concept = [data.concept0, data.concept1];
        if (id === "about") {
          body.sections = state.pages.about.sections.map(function (section, index) {
            return [data["sectionTitle" + index] || section[0], data["sectionText" + index] || section[1]];
          });
        }
        api("/api/pages/" + id, { method: "PUT", json: body }).then(reload).catch(showError);
      });
    });
  }

  function pageIntro(id, heading, page) {
    return '<form class="editor" data-page="' + id + '"><h2>' + heading + "</h2>" + field("Заголовок", page.title, "title") + field("Лид", page.lede, "lede", true) + '<div class="admin-actions"><button type="submit">Сохранить</button></div></form>';
  }

  function renderDirections() {
    panel.innerHTML = state.directions.map(function (item) {
      return '<form class="editor" data-id="' + escapeAttr(item.slug) + '"><h2>' + escapeText(item.title) + "</h2>" + field("Название", item.title, "title") + field("Кратко", item.summary, "summary", true) + field("Задачи", item.tasks, "tasks", true) + field("Подход", item.approach, "approach", true) + '<div class="admin-actions"><button type="submit">Сохранить</button><button type="button" data-hide="' + (item.status === "hidden" ? "published" : "hidden") + '">' + (item.status === "hidden" ? "Показать" : "Скрыть") + "</button></div></form>";
    }).join("");
    panel.querySelectorAll("form").forEach(function (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var data = read(form);
        data.status = form.querySelector("[data-hide]").getAttribute("data-hide") === "published" ? "hidden" : "published";
        api("/api/directions/" + form.getAttribute("data-id"), { method: "PUT", json: data }).then(reload).catch(showError);
      });
      form.querySelector("[data-hide]").addEventListener("click", function () {
        var data = read(form);
        data.status = form.querySelector("[data-hide]").getAttribute("data-hide");
        api("/api/directions/" + form.getAttribute("data-id"), { method: "PUT", json: data }).then(reload).catch(showError);
      });
    });
  }

  function renderProducts() {
    panel.innerHTML = '<p class="notice">Пустая ссылка остаётся пустой. Адрес не придумывается. Карточку можно скрыть, но не удалить.</p>' + state.products.map(function (item) {
      var hidden = item.visibility === "hidden";
      return '<form class="editor" data-id="' + escapeAttr(item.id) + '"><h2>' + escapeText(item.name) + "</h2>" + field("Название", item.name, "name") + field("Категория", item.category, "category") + field("Статус", item.status, "statusText") + field("Описание", item.summary, "summary", true) + field("Ссылка", item.href, "href") + field("Текст ссылки", item.linkLabel, "linkLabel") + '<div class="admin-actions"><button type="submit">Сохранить</button><button type="button" data-hide="' + (hidden ? "published" : "hidden") + '">' + (hidden ? "Показать" : "Скрыть") + "</button></div></form>";
    }).join("");
    panel.querySelectorAll("form").forEach(function (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var data = read(form);
        data.status = form.querySelector("[data-hide]").getAttribute("data-hide") === "published" ? "hidden" : "published";
        api("/api/products/" + form.getAttribute("data-id"), { method: "PUT", json: data }).then(reload).catch(showError);
      });
      form.querySelector("[data-hide]").addEventListener("click", function () {
        var data = read(form);
        data.status = form.querySelector("[data-hide]").getAttribute("data-hide");
        api("/api/products/" + form.getAttribute("data-id"), { method: "PUT", json: data }).then(reload).catch(showError);
      });
    });
  }

  function renderPlatforms() {
    panel.innerHTML = '<h2>Источники импорта</h2><div id="sources-list" class="stack"><p class="notice">Загрузка…</p></div>'
      + state.platforms.map(function (item) {
        return '<form class="editor" data-id="' + escapeAttr(item.id) + '"><h2>' + escapeText(item.name) + "</h2>" + field("Название", item.name, "name") + field("Ссылка", item.href, "href") + '<div class="admin-actions"><button type="submit">Сохранить</button></div></form>';
      }).join("") + '<form class="editor" id="new-platform"><h2>Новая площадка</h2>' + field("Название", "", "name") + field("Ссылка", "", "href") + '<div class="admin-actions"><button type="submit">Добавить</button></div></form>';
    bindSave("/api/platforms/");
    document.querySelector("#new-platform").addEventListener("submit", function (event) {
      event.preventDefault();
      api("/api/platforms", { method: "POST", json: read(event.currentTarget) }).then(reload).catch(showError);
    });
    api("/api/sources").then(function (result) {
      var box = document.querySelector("#sources-list");
      if (!box) return;
      box.innerHTML = (result.sources || []).map(function (item) {
        return '<article class="admin-card"><h3>' + escapeText(item.label) + '</h3><p class="status">' + escapeText(item.readinessLabel || item.readiness) + '</p><p class="notice">Режим: ' + escapeText(item.mode || "") + (item.secret ? ". Секрет: " + escapeText(item.secret) : "") + "</p></article>";
      }).join("") || '<p class="notice">Каталог источников пуст.</p>';
    }).catch(showError);
  }

  function categorySelect(value) {
    var current = value || "articles";
    var options = (state.categories || []).map(function (item) {
      return '<option value="' + escapeAttr(item.id) + '"' + (item.id === current ? " selected" : "") + ">"
        + escapeText(item.title) + " (" + escapeText(item.id) + ")</option>";
    }).join("");
    if (!options) {
      options = '<option value="articles">articles</option>';
    }
    return '<label>Категория<select data-key="category">' + options + "</select></label>";
  }

  function categoryTitle(id) {
    var found = (state.categories || []).find(function (item) { return item.id === id; });
    return found ? found.title : id;
  }

  function renderBlockEditor(block, index) {
    var label = BLOCK_LABELS[block.type] || block.type;
    var body = "";
    if (block.type === "heading") {
      body = '<label>Текст<input data-block-field="text" value="' + escapeAttr(block.text || "") + '"></label>'
        + '<label>Уровень<select data-block-field="level">'
        + '<option value="2"' + (block.level !== 3 ? " selected" : "") + ">H2</option>"
        + '<option value="3"' + (block.level === 3 ? " selected" : "") + ">H3</option>"
        + "</select></label>";
    } else if (block.type === "paragraph" || block.type === "quote") {
      body = '<label>Текст<textarea data-block-field="text" rows="5">' + escapeText(block.text || "") + "</textarea></label>";
    } else if (block.type === "list") {
      body = '<label>Пункты (каждый с новой строки)<textarea data-block-field="items" rows="5">' + escapeText((block.items || []).join("\n")) + "</textarea></label>"
        + '<label><input type="checkbox" data-block-field="ordered"' + (block.ordered ? " checked" : "") + "> Нумерованный список</label>";
    } else if (block.type === "link") {
      body = '<label>Подпись<input data-block-field="label" value="' + escapeAttr(block.label || "") + '"></label>'
        + '<label>HTTPS-ссылка<input data-block-field="href" value="' + escapeAttr(block.href || "") + '"></label>';
    } else if (block.type === "image") {
      body = '<label>Ключ медиа<input data-block-field="key" value="' + escapeAttr(block.key || "") + '"></label>'
        + '<label>Или HTTPS URL<input data-block-field="src" value="' + escapeAttr(block.src || "") + '"></label>'
        + '<label>Подпись<input data-block-field="alt" value="' + escapeAttr(block.alt || "") + '"></label>'
        + (block.key
          ? '<figure class="media-preview"><img src="/media/' + escapeAttr(block.key) + '" alt=""></figure>'
          : (block.src ? '<figure class="media-preview"><img src="' + escapeAttr(block.src) + '" alt=""></figure>' : ""));
    } else if (block.type === "divider") {
      body = '<p class="notice">Горизонтальный разделитель без текста.</p>';
    } else {
      body = '<label>Текст<textarea data-block-field="text" rows="4">' + escapeText(block.text || "") + "</textarea></label>";
    }
    return '<article class="block-row" data-block-index="' + index + '" data-block-type="' + escapeAttr(block.type) + '">'
      + '<div class="block-row__head"><strong>' + escapeText(label) + "</strong>"
      + '<div class="admin-actions">'
      + '<button type="button" data-move-up="' + index + '"' + (index === 0 ? " disabled" : "") + ">↑</button>"
      + '<button type="button" data-move-down="' + index + '"' + (index === draft.blocks.length - 1 ? " disabled" : "") + ">↓</button>"
      + '<button type="button" data-remove="' + index + '">Убрать</button>'
      + "</div></div>" + body + "</article>";
  }

  function syncDraftFromForm() {
    var form = document.querySelector("#publication");
    if (form) Object.assign(draft, read(form));
    syncBlocksFromDom();
  }

  function syncBlocksFromDom() {
    var rows = panel.querySelectorAll("[data-block-index]");
    if (!rows.length && draft.blocks.length) return;
    if (!rows.length) {
      draft.blocks = [];
      return;
    }
    var next = [];
    rows.forEach(function (row) {
      var type = row.getAttribute("data-block-type") || "paragraph";
      var block = { type: type };
      if (type === "heading") {
        block.text = (row.querySelector('[data-block-field="text"]') || {}).value || "";
        block.level = Number((row.querySelector('[data-block-field="level"]') || {}).value || 2) === 3 ? 3 : 2;
      } else if (type === "paragraph" || type === "quote") {
        block.text = (row.querySelector('[data-block-field="text"]') || {}).value || "";
      } else if (type === "list") {
        block.items = String((row.querySelector('[data-block-field="items"]') || {}).value || "").split("\n").map(function (line) {
          return line.trim();
        }).filter(Boolean);
        block.ordered = Boolean((row.querySelector('[data-block-field="ordered"]') || {}).checked);
      } else if (type === "link") {
        block.label = (row.querySelector('[data-block-field="label"]') || {}).value || "";
        block.href = (row.querySelector('[data-block-field="href"]') || {}).value || "";
      } else if (type === "image") {
        block.key = (row.querySelector('[data-block-field="key"]') || {}).value || "";
        block.src = (row.querySelector('[data-block-field="src"]') || {}).value || "";
        block.alt = (row.querySelector('[data-block-field="alt"]') || {}).value || "";
      } else if (type === "divider") {
        block = { type: "divider" };
      } else {
        block.text = (row.querySelector('[data-block-field="text"]') || {}).value || "";
      }
      next.push(block);
    });
    draft.blocks = next;
  }

  function filteredPublications() {
    var query = String(listQuery || "").trim().toLowerCase();
    return (state.publications || []).filter(function (item) {
      if (listStatus !== "all" && item.status !== listStatus) return false;
      if (!query) return true;
      var hay = [item.title, item.slug, item.summary, item.category, categoryTitle(item.category)].join(" ").toLowerCase();
      return hay.indexOf(query) >= 0;
    });
  }

  function renderPublications() {
    var blocksHtml = draft.blocks.length
      ? '<div class="block-editor" data-blocks>' + draft.blocks.map(renderBlockEditor).join("") + "</div>"
      : '<p class="notice">Блоков пока нет. Добавьте абзац, подзаголовок или другой элемент ниже.</p>';
    var coverNote = draft.coverNote ? '<p class="notice">Обложка найдена у источника: ' + escapeText(draft.coverNote) + ". Файл не копируется автоматически — загрузите его в поле обложки выше или во вкладке «Медиа».</p>" : "";
    var listItems = filteredPublications();
    var listHtml = listItems.map(function (item) {
      var unpublish = item.status === "published" ? '<button type="button" data-unpublish="' + escapeAttr(item.id) + '">Снять с публикации</button>' : "";
      var openLink = item.status === "published" && item.slug
        ? '<a class="text-link" href="/publications/' + escapeAttr(item.slug) + '/" target="_blank" rel="noopener noreferrer">Открыть</a>'
        : "";
      return '<article class="admin-card" data-pub-card="' + escapeAttr(item.id) + '">'
        + "<h3>" + escapeText(item.title) + "</h3>"
        + '<p class="status">' + escapeText(item.status === "published" ? "опубликовано" : "черновик")
        + " · " + escapeText(categoryTitle(item.category))
        + (item.date ? " · " + escapeText(item.date) : "")
        + (item.slug ? " · /" + escapeText(item.slug) + "/" : "")
        + "</p>"
        + '<div class="admin-actions"><button type="button" data-edit="' + escapeAttr(item.id) + '">Править</button>' + unpublish
        + openLink
        + '<button type="button" data-delete="' + escapeAttr(item.id) + '">Удалить</button></div></article>';
    }).join("") || '<p class="notice">Нет публикаций по текущему фильтру.</p>';

    var canReset = Boolean(draft.id || draft.title || draft.summary || draft.slug || draft.coverKey || (draft.blocks && draft.blocks.length));
    panel.innerHTML = '<form class="editor" id="publication"><div class="editor-head"><h2>' + (draft.id ? "Редактирование" : "Новая публикация") + "</h2>"
      + (canReset ? '<button type="button" data-new-publication>Сбросить</button>' : "") + "</div>"
      + field("Заголовок", draft.title, "title") + field("Описание", draft.summary, "summary", true) + field("Адрес", draft.slug, "slug")
      + '<p class="notice" data-slug-hint>' + (draft.slug
        ? ("Публичный путь: /publications/" + escapeText(draft.slug) + "/")
        : "Если адрес пуст, он будет собран из заголовка при сохранении.") + "</p>"
      + categorySelect(draft.category) + field("Дата", draft.date, "date") + field("Автор", draft.author, "author")
      + field("Источник", draft.sourceName, "sourceName") + field("Ссылка на оригинал", draft.sourceUrl, "sourceUrl")
      + coverControls(draft.coverKey)
      + coverNote
      + '<h3 class="block-editor__title">Содержание</h3>'
      + '<div class="block-tools"><button type="button" data-block="heading">Подзаголовок</button><button type="button" data-block="paragraph">Абзац</button><button type="button" data-block="list">Список</button><button type="button" data-block="quote">Цитата</button><button type="button" data-block="link">Ссылка</button><button type="button" data-block="image">Изображение</button><button type="button" data-block="divider">Разделитель</button></div>'
      + blocksHtml
      + '<div class="admin-actions"><button type="button" id="preview">Предпросмотр</button><button type="submit" data-status="draft">Черновик</button><button type="submit" data-status="published">Опубликовать</button></div></form>'
      + '<h2>Импорт по ссылке</h2><p class="notice">VC.ru / Open Graph — реальный импорт. Telegram — частичный. VK — при токене или вручную.</p><form class="editor" id="importer">' + field("URL (VC.ru, Telegram, VK или другая HTTPS-страница)", "", "url") + '<div class="admin-actions"><button type="submit">Получить метаданные</button></div></form>'
      + '<h2>Все публикации</h2>'
      + '<div class="list-toolbar">'
      + '<label class="list-search">Поиск<input type="search" id="pub-search" value="' + escapeAttr(listQuery) + '" placeholder="Заголовок, адрес, категория"></label>'
      + '<div class="admin-nav" role="group" aria-label="Статус">'
      + '<button type="button" data-list-status="all" aria-pressed="' + (listStatus === "all" ? "true" : "false") + '">Все</button>'
      + '<button type="button" data-list-status="draft" aria-pressed="' + (listStatus === "draft" ? "true" : "false") + '">Черновики</button>'
      + '<button type="button" data-list-status="published" aria-pressed="' + (listStatus === "published" ? "true" : "false") + '">Опубликованные</button>'
      + "</div></div>"
      + listHtml;

    document.querySelector("#publication").addEventListener("submit", function (event) {
      event.preventDefault();
      var status = event.submitter ? event.submitter.getAttribute("data-status") : "draft";
      savePublication(status);
    });
    var newPublication = panel.querySelector("[data-new-publication]");
    if (newPublication) {
      newPublication.addEventListener("click", function () {
        syncDraftFromForm();
        if ((draft.id || draft.title || draft.summary || draft.coverKey || (draft.blocks && draft.blocks.length))
          && !window.confirm("Сбросить текущую форму и начать новую публикацию?")) return;
        draft = emptyPublication();
        listQuery = "";
        renderPublications();
        showSuccess("Форма очищена для новой публикации.");
      });
    }
    var slugInput = document.querySelector('#publication [data-key="slug"]');
    var slugHint = document.querySelector("[data-slug-hint]");
    if (slugInput && slugHint) {
      slugInput.addEventListener("input", function () {
        var value = String(slugInput.value || "").trim().toLowerCase();
        slugHint.textContent = value
          ? ("Публичный путь: /publications/" + value + "/")
          : "Если адрес пуст, он будет собран из заголовка при сохранении.";
      });
    }
    bindCoverControls(panel);
    document.querySelector("#preview").addEventListener("click", function () {
      var body = currentPublication("draft");
      api("/api/publications/preview/preview", { method: "POST", json: body }).then(function (html) {
        var existing = panel.querySelector("[data-preview-panel]");
        if (existing) existing.remove();
        var box = document.createElement("section");
        box.className = "preview-panel";
        box.setAttribute("data-preview-panel", "1");
        box.innerHTML = '<div class="preview-panel__head"><h2>Предпросмотр</h2><button type="button" data-preview-close>Закрыть</button></div>';
        var frame = document.createElement("iframe");
        frame.title = "Предпросмотр публикации";
        frame.sandbox = "allow-same-origin";
        frame.srcdoc = html;
        box.appendChild(frame);
        panel.appendChild(box);
        box.querySelector("[data-preview-close]").addEventListener("click", function () {
          box.remove();
        });
        box.scrollIntoView({ behavior: "smooth", block: "start" });
      }).catch(showError);
    });
    panel.querySelectorAll("[data-block]").forEach(function (button) {
      button.addEventListener("click", function () { addBlock(button.getAttribute("data-block")); });
    });
    panel.querySelectorAll("[data-remove]").forEach(function (button) {
      button.addEventListener("click", function () {
        syncDraftFromForm();
        draft.blocks.splice(Number(button.getAttribute("data-remove")), 1);
        render();
      });
    });
    panel.querySelectorAll("[data-move-up]").forEach(function (button) {
      button.addEventListener("click", function () {
        syncDraftFromForm();
        var index = Number(button.getAttribute("data-move-up"));
        if (index < 1) return;
        var swap = draft.blocks[index - 1];
        draft.blocks[index - 1] = draft.blocks[index];
        draft.blocks[index] = swap;
        render();
      });
    });
    panel.querySelectorAll("[data-move-down]").forEach(function (button) {
      button.addEventListener("click", function () {
        syncDraftFromForm();
        var index = Number(button.getAttribute("data-move-down"));
        if (index >= draft.blocks.length - 1) return;
        var swap = draft.blocks[index + 1];
        draft.blocks[index + 1] = draft.blocks[index];
        draft.blocks[index] = swap;
        render();
      });
    });
    var search = document.querySelector("#pub-search");
    if (search) {
      search.addEventListener("input", function () {
        listQuery = search.value;
        // Soft refresh list without losing editor: re-render fully is simpler and preserves draft via sync.
        syncDraftFromForm();
        render();
        var again = document.querySelector("#pub-search");
        if (again) {
          again.focus();
          var end = again.value.length;
          again.setSelectionRange(end, end);
        }
      });
    }
    panel.querySelectorAll("[data-list-status]").forEach(function (button) {
      button.addEventListener("click", function () {
        syncDraftFromForm();
        listStatus = button.getAttribute("data-list-status") || "all";
        render();
      });
    });
    document.querySelector("#importer").addEventListener("submit", function (event) {
      event.preventDefault();
      syncDraftFromForm();
      api("/api/import", { method: "POST", json: read(event.currentTarget) }).then(function (result) {
        if (result.error) throw new Error(result.error);
        draft.title = result.title || draft.title;
        draft.summary = result.summary || draft.summary;
        draft.date = result.date || draft.date;
        draft.author = result.author || draft.author || "";
        draft.sourceName = result.sourceName || result.source || "";
        draft.sourceUrl = result.sourceUrl || "";
        draft.externalId = result.externalId || draft.externalId || "";
        draft.coverNote = result.coverUrl || "";
        if (!draft.slug && result.suggestedSlug) draft.slug = result.suggestedSlug;
        render();
        if (result.duplicate) {
          showSuccess("Внимание: похожая публикация уже есть («" + result.duplicate.title + "»). Проверьте дубликат перед сохранением.");
          return;
        }
        if (result.needs_manual) {
          showSuccess(result.unavailable || "Заполните поля вручную. Автоматический импорт для этого источника пока недоступен.");
          return;
        }
        showSuccess("Метаданные импортированы. Проверьте поля и сохраните публикацию.");
      }).catch(showError);
    });
    panel.querySelectorAll("[data-edit]").forEach(function (button) {
      button.addEventListener("click", function () {
        var item = state.publications.find(function (entry) { return entry.id === button.getAttribute("data-edit"); });
        draft = Object.assign(emptyPublication(), item, { blocks: (item.blocks || []).slice() });
        render();
        var form = document.querySelector("#publication");
        if (form) form.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    panel.querySelectorAll("[data-delete]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (!window.confirm("Удалить публикацию безвозвратно?")) return;
        api("/api/publications/" + button.getAttribute("data-delete"), { method: "DELETE" }).then(function () {
          return reload().then(function () { showSuccess("Публикация удалена."); });
        }).catch(showError);
      });
    });
    panel.querySelectorAll("[data-unpublish]").forEach(function (button) {
      button.addEventListener("click", function () {
        var item = state.publications.find(function (entry) { return entry.id === button.getAttribute("data-unpublish"); });
        api("/api/publications/" + item.id, { method: "PUT", json: Object.assign({}, item, { status: "draft" }) }).then(function () {
          return reload().then(function () { showSuccess("Публикация снята с публикации."); });
        }).catch(showError);
      });
    });
  }

  function renderCategories() {
    panel.innerHTML = '<p class="notice">Четыре основные категории можно переименовать, но не удалить.</p>' + state.categories.map(function (item) {
      return '<form class="editor" data-id="' + escapeAttr(item.id) + '"><h2>' + escapeText(item.title) + "</h2>" + field("Название", item.title, "title") + field("Пояснение", item.text, "text", true) + '<div class="admin-actions"><button type="submit">Сохранить</button>' + (item.locked ? "" : '<button type="button" data-delete="' + escapeAttr(item.id) + '">Удалить</button>') + "</div></form>";
    }).join("") + '<form class="editor" id="new-category"><h2>Новая категория</h2>' + field("Идентификатор", "", "id") + field("Название", "", "title") + field("Пояснение", "", "text", true) + '<div class="admin-actions"><button type="submit">Добавить</button></div></form>';
    panel.querySelectorAll("form[data-id]").forEach(function (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var data = read(form);
        data.id = form.getAttribute("data-id");
        api("/api/categories", { method: "POST", json: data }).then(function () {
          return reload().then(function () { showSuccess("Категория сохранена."); });
        }).catch(showError);
      });
    });
    panel.querySelectorAll("[data-delete]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (!window.confirm("Удалить категорию?")) return;
        api("/api/categories/" + button.getAttribute("data-delete"), { method: "DELETE" }).then(function () {
          return reload().then(function () { showSuccess("Категория удалена."); });
        }).catch(showError);
      });
    });
    document.querySelector("#new-category").addEventListener("submit", function (event) {
      event.preventDefault();
      api("/api/categories", { method: "POST", json: read(event.currentTarget) }).then(function () {
        return reload().then(function () { showSuccess("Категория добавлена."); });
      }).catch(showError);
    });
  }

  function addBlock(type) {
    syncDraftFromForm();
    if (type === "divider") draft.blocks.push({ type: "divider" });
    else if (type === "list") draft.blocks.push({ type: "list", ordered: false, items: [] });
    else if (type === "link") draft.blocks.push({ type: "link", href: "", label: "" });
    else if (type === "image") draft.blocks.push({ type: "image", key: "", src: "", alt: "" });
    else if (type === "heading") draft.blocks.push({ type: "heading", level: 2, text: "" });
    else if (type === "quote") draft.blocks.push({ type: "quote", text: "" });
    else draft.blocks.push({ type: "paragraph", text: "" });
    render();
    var rows = panel.querySelectorAll("[data-block-index]");
    var last = rows[rows.length - 1];
    if (last) {
      var focusable = last.querySelector("textarea, input, select");
      if (focusable) focusable.focus();
    }
  }

  function currentPublication(status) {
    syncDraftFromForm();
    return Object.assign({}, draft, read(document.querySelector("#publication")), { status: status, blocks: draft.blocks.slice() });
  }

  function pruneBlocksForSave(blocks) {
    var kept = [];
    var error = "";
    (blocks || []).forEach(function (block) {
      if (!block || !block.type) return;
      if (block.type === "divider") {
        kept.push({ type: "divider" });
        return;
      }
      if (block.type === "heading" || block.type === "paragraph" || block.type === "quote") {
        var text = String(block.text || "").trim();
        if (!text) return;
        if (block.type === "heading") kept.push({ type: "heading", level: block.level === 3 ? 3 : 2, text: text });
        else kept.push({ type: block.type, text: text });
        return;
      }
      if (block.type === "list") {
        var items = (block.items || []).map(function (item) { return String(item || "").trim(); }).filter(Boolean);
        if (!items.length) return;
        kept.push({ type: "list", ordered: Boolean(block.ordered), items: items });
        return;
      }
      if (block.type === "link") {
        var href = String(block.href || "").trim();
        var label = String(block.label || "").trim();
        if (!href && !label) return;
        if (!label || !href) {
          error = error || "В блоке ссылки нужны подпись и HTTPS-адрес.";
          return;
        }
        if (!/^https:\/\//i.test(href)) {
          error = error || "Ссылка в содержании должна начинаться с https://.";
          return;
        }
        kept.push({ type: "link", href: href, label: label });
        return;
      }
      if (block.type === "image") {
        var key = String(block.key || "").trim();
        var src = String(block.src || "").trim();
        var alt = String(block.alt || "").trim();
        if (!key && !src) return;
        if (src && !/^https:\/\//i.test(src)) {
          error = error || "URL изображения должен начинаться с https://.";
          return;
        }
        kept.push({ type: "image", key: key, src: src, alt: alt });
      }
    });
    return { blocks: kept, error: error };
  }

  function savePublication(status) {
    var body = currentPublication(status);
    if (!String(body.title || "").trim() || !String(body.summary || "").trim()) {
      showError(new Error("Нужны заголовок и описание."));
      return;
    }
    if (!String(body.slug || "").trim()) body.slug = "";
    if (body.sourceUrl) body.sourceUrl = String(body.sourceUrl).trim();
    if (body.coverKey) body.coverKey = String(body.coverKey).trim();
    var pruned = pruneBlocksForSave(body.blocks);
    if (pruned.error) {
      showError(new Error(pruned.error));
      return;
    }
    body.blocks = pruned.blocks;
    draft.blocks = pruned.blocks.slice();
    var slug = String(body.slug || "").trim().toLowerCase();
    if (slug) {
      var clash = (state.publications || []).find(function (item) {
        return item.slug === slug && item.id !== draft.id;
      });
      if (clash) {
        showError(new Error("Адрес «" + slug + "» уже занят публикацией «" + clash.title + "»."));
        return;
      }
    }
    var path = draft.id ? "/api/publications/" + draft.id : "/api/publications";
    api(path, { method: draft.id ? "PUT" : "POST", json: body }).then(function () {
      draft = emptyPublication();
      return reload().then(function () {
        showSuccess(status === "published"
          ? "Публикация сохранена и опубликована."
          : "Черновик сохранён.");
      });
    }).catch(showError);
  }

  function pathLabel(path) {
    var value = String(path || "");
    if (value === "/") return "Главная";
    if (value === "/publications/") return "Публикации";
    if (value === "/about/") return "О проекте";
    if (value === "/directions/") return "Направления";
    if (value === "/products/") return "Продукты";
    if (value === "/media/") return "Медиа";
    if (value === "/contacts/") return "Контакты";
    var pubMatch = value.match(/^\/publications\/([^/]+)\/?$/);
    if (pubMatch) {
      var found = (state.publications || []).find(function (item) { return item.slug === pubMatch[1]; });
      if (found) return found.title;
    }
    var dirMatch = value.match(/^\/directions\/([^/]+)\/?$/);
    if (dirMatch) {
      var direction = (state.directions || []).find(function (item) { return item.slug === dirMatch[1]; });
      if (direction) return direction.title;
    }
    return value;
  }

  function renderStats() {
    panel.innerHTML = '<p class="notice">Только просмотры страниц этого сайта. Внешние просмотры VC.ru, Telegram и VK сюда не входят.</p><p class="notice">Нужны таблицы из schema/d1-engagement.sql.</p>';
    api("/api/stats?days=30").then(function (result) {
      var popular = (result.popular || []).map(function (item) {
        var label = pathLabel(item.path);
        var secondary = label === item.path ? "" : '<p class="notice">' + escapeText(item.path) + "</p>";
        return '<article class="admin-card"><h3>' + escapeText(label) + "</h3>" + secondary
          + '<p class="status">' + escapeText(String(item.views)) + " просмотров за период</p></article>";
      }).join("") || '<p class="notice">Пока нет данных.</p>';
      panel.innerHTML = '<p class="notice">Метрика: site_views. Период с ' + escapeText(result.fromDay || "") + ".</p>"
        + "<p>Всего: " + escapeText(String(result.total || 0)) + "</p>"
        + '<h2>Популярные пути</h2>' + popular;
    }).catch(showError);
  }

  function renderComments() {
    panel.innerHTML = '<p class="notice">Комментарии сайта проходят модерацию перед публикацией. Регистрация пользователей не требуется.</p>';
    return api("/api/comments?status=pending").then(function (result) {
      var rows = (result.comments || []).map(function (item) {
        var pub = publicationLabel(item.publication_id);
        var pubMeta = pub.href
          ? '<a class="text-link" href="' + escapeAttr(pub.href) + '" target="_blank" rel="noopener noreferrer">' + escapeText(pub.title) + '</a>'
          : escapeText(pub.title);
        return '<article class="admin-card" data-id="' + escapeAttr(item.id) + '">'
          + "<h3>" + escapeText(item.author_name) + "</h3>"
          + '<p class="status">' + pubMeta + " · " + escapeText(item.created_at) + "</p>"
          + "<p>" + escapeText(item.body) + "</p>"
          + '<div class="admin-actions">'
          + '<button type="button" data-approve="' + escapeAttr(item.id) + '">Одобрить</button>'
          + '<button type="button" data-reject="' + escapeAttr(item.id) + '">Отклонить</button>'
          + '<button type="button" data-remove="' + escapeAttr(item.id) + '">Удалить</button>'
          + "</div></article>";
      }).join("") || '<p class="notice">Очередь модерации пуста.</p>';
      panel.innerHTML = '<h2>На модерации</h2>' + rows;
      panel.querySelectorAll("[data-approve]").forEach(function (button) {
        button.addEventListener("click", function () {
          api("/api/comments/" + button.getAttribute("data-approve") + "/status", {
            method: "POST",
            json: { status: "approved" }
          }).then(function () {
            return renderComments();
          }).then(function () {
            showSuccess("Комментарий одобрен.");
          }).catch(showError);
        });
      });
      panel.querySelectorAll("[data-reject]").forEach(function (button) {
        button.addEventListener("click", function () {
          api("/api/comments/" + button.getAttribute("data-reject") + "/status", {
            method: "POST",
            json: { status: "rejected" }
          }).then(function () {
            return renderComments();
          }).then(function () {
            showSuccess("Комментарий отклонён.");
          }).catch(showError);
        });
      });
      panel.querySelectorAll("[data-remove]").forEach(function (button) {
        button.addEventListener("click", function () {
          api("/api/comments/" + button.getAttribute("data-remove"), { method: "DELETE" }).then(function () {
            return renderComments();
          }).then(function () {
            showSuccess("Комментарий удалён.");
          }).catch(showError);
        });
      });
    });
  }

  function renderMedia() {
    panel.innerHTML = '<form class="editor" id="upload"><label>Файл изображения<input type="file" accept="image/png,image/jpeg,image/webp" name="file" required></label><div class="admin-actions"><button type="submit">Загрузить</button></div></form>'
      + '<p class="notice">После загрузки можно сразу вставить ключ в обложку текущего черновика или добавить блок изображения.</p>'
      + '<div id="uploaded"></div>';
    document.querySelector("#upload").addEventListener("submit", function (event) {
      event.preventDefault();
      var data = new FormData(event.currentTarget);
      api("/api/media", { method: "POST", body: data, headers: {} }).then(function (result) {
        var box = document.querySelector("#uploaded");
        box.innerHTML = mediaResultCard(result.id);
        bindMediaResult(box);
        showSuccess("Файл загружен.");
      }).catch(showError);
    });
  }

  function bindSave(prefix) {
    panel.querySelectorAll("form[data-id]").forEach(function (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        api(prefix + form.getAttribute("data-id"), { method: "PUT", json: read(form) }).then(reload).catch(showError);
      });
    });
  }

  function reload() {
    return api("/api/content").then(function (next) {
      state = next;
      render();
    });
  }

  function enter() {
    return api("/api/session").then(function (session) {
      showWorkspace(session.email);
      return reload();
    }).catch(function () {
      showLogin();
    });
  }

  document.querySelectorAll("[data-tab]").forEach(function (button) {
    button.addEventListener("click", function () {
      tab = button.getAttribute("data-tab");
      document.querySelectorAll("[data-tab]").forEach(function (item) {
        item.setAttribute("aria-pressed", item === button ? "true" : "false");
      });
      render();
    });
  });

  document.querySelector("#login-form").addEventListener("submit", function (event) {
    event.preventDefault();
    loginError.hidden = true;
    var form = event.currentTarget;
    var password = form.password.value;
    api("/api/login", { method: "POST", json: { password: password } }).then(function (result) {
      form.reset();
      showWorkspace(result.email);
      return reload();
    }).catch(function (error) {
      showLoginError(error.message);
    });
  });

  logoutButton.addEventListener("click", function () {
    api("/api/logout", { method: "POST", json: {} }).finally(function () {
      showLogin();
    });
  });

  enter();
})();
