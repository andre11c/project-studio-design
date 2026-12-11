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
    return '<label>' + label + (multiline
      ? '<textarea data-key="' + key + '" rows="4">' + escapeText(value || "") + "</textarea>"
      : '<input data-key="' + key + '" value="' + escapeAttr(value || "") + '">') + "</label>";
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
      panel.innerHTML = '<p class="notice">Навигация сайта здесь не удаляется. Публичная страница меняется после сохранения, когда подключена база D1. До первого сохранения сайт остаётся статическим.</p><p>Публикаций: ' + state.publications.length + ". Площадок: " + state.platforms.length + ".</p>";
      return;
    }
    if (tab === "pages") return renderPages();
    if (tab === "directions") return renderDirections();
    if (tab === "products") return renderProducts();
    if (tab === "platforms") return renderPlatforms();
    if (tab === "publications") return renderPublications();
    if (tab === "categories") return renderCategories();
    if (tab === "stats") return renderStats();
    if (tab === "comments") return renderComments();
    if (tab === "media") return renderMedia();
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
        return '<article class="admin-card"><h3>' + escapeText(item.label) + '</h3><p class="status">' + escapeText(item.readinessLabel || item.readiness) + "</p><p class="notice">Режим: " + escapeText(item.mode || "") + (item.secret ? ". Секрет: " + escapeText(item.secret) : "") + "</p></article>";
      }).join("") || '<p class="notice">Каталог источников пуст.</p>';
    }).catch(showError);
  }

  function renderPublications() {
    var blocks = draft.blocks.map(function (block, index) {
      return '<p class="notice">' + escapeText(block.type) + " " + escapeText(block.text || block.label || "") + ' <button type="button" data-remove="' + index + '">Убрать</button></p>';
    }).join("");
    var coverNote = draft.coverNote ? '<p class="notice">Обложка найдена у источника: ' + escapeText(draft.coverNote) + ". Файл не копируется. Загрузите изображение во вкладке «Медиа» и вставьте ключ.</p>" : "";
    panel.innerHTML = '<form class="editor" id="publication"><h2>' + (draft.id ? "Редактирование" : "Новая публикация") + "</h2>"
      + field("Заголовок", draft.title, "title") + field("Описание", draft.summary, "summary", true) + field("Адрес", draft.slug, "slug") + field("Категория", draft.category, "category") + field("Дата", draft.date, "date") + field("Автор", draft.author, "author") + field("Источник", draft.sourceName, "sourceName") + field("Ссылка на оригинал", draft.sourceUrl, "sourceUrl") + field("Ключ обложки", draft.coverKey, "coverKey")
      + coverNote
      + '<div class="block-tools"><button type="button" data-block="heading">Подзаголовок</button><button type="button" data-block="paragraph">Абзац</button><button type="button" data-block="list">Список</button><button type="button" data-block="quote">Цитата</button><button type="button" data-block="link">Ссылка</button><button type="button" data-block="image">Изображение</button><button type="button" data-block="divider">Разделитель</button></div>'
      + blocks
      + '<div class="admin-actions"><button type="button" id="preview">Предпросмотр</button><button type="submit" data-status="draft">Черновик</button><button type="submit" data-status="published">Опубликовать</button></div></form>'
      + '<h2>Импорт по ссылке</h2><p class="notice">VC.ru / Open Graph — реальный импорт. Telegram — частичный (URL + опционально Bot API). VK — реальный при VK_ACCESS_TOKEN, иначе разбор URL и ручной ввод. Внешние просмотры площадок не смешиваются с аналитикой сайта.</p><form class="editor" id="importer">' + field("URL (VC.ru, Telegram, VK или другая HTTPS-страница)", "", "url") + '<div class="admin-actions"><button type="submit">Получить метаданные</button></div></form>'
      + state.publications.map(function (item) {
        var unpublish = item.status === "published" ? '<button type="button" data-unpublish="' + escapeAttr(item.id) + '">Снять с публикации</button>' : "";
        return '<article class="admin-card"><h3>' + escapeText(item.title) + '</h3><p class="status">' + escapeText(item.status) + '</p><div class="admin-actions"><button type="button" data-edit="' + escapeAttr(item.id) + '">Править</button>' + unpublish + '<button type="button" data-delete="' + escapeAttr(item.id) + '">Удалить</button></div></article>';
      }).join("");
    document.querySelector("#publication").addEventListener("submit", function (event) {
      event.preventDefault();
      var status = event.submitter ? event.submitter.getAttribute("data-status") : "draft";
      savePublication(status);
    });
    document.querySelector("#preview").addEventListener("click", function () {
      var body = currentPublication("draft");
      api("/api/publications/preview/preview", { method: "POST", json: body }).then(function (html) {
        var frame = document.createElement("iframe");
        frame.title = "Предпросмотр";
        frame.sandbox = "allow-same-origin";
        frame.srcdoc = html;
        frame.style.width = "100%";
        frame.style.minHeight = "480px";
        frame.style.border = "1px solid var(--line)";
        panel.appendChild(frame);
      }).catch(showError);
    });
    panel.querySelectorAll("[data-block]").forEach(function (button) {
      button.addEventListener("click", function () { addBlock(button.getAttribute("data-block")); });
    });
    panel.querySelectorAll("[data-remove]").forEach(function (button) {
      button.addEventListener("click", function () {
        draft.blocks.splice(Number(button.getAttribute("data-remove")), 1);
        render();
      });
    });
    document.querySelector("#importer").addEventListener("submit", function (event) {
      event.preventDefault();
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
        draft = Object.assign(emptyPublication(), item, { blocks: item.blocks || [] });
        render();
      });
    });
    panel.querySelectorAll("[data-delete]").forEach(function (button) {
      button.addEventListener("click", function () {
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
        api("/api/categories", { method: "POST", json: data }).then(reload).catch(showError);
      });
    });
    panel.querySelectorAll("[data-delete]").forEach(function (button) {
      button.addEventListener("click", function () {
        api("/api/categories/" + button.getAttribute("data-delete"), { method: "DELETE" }).then(reload).catch(showError);
      });
    });
    document.querySelector("#new-category").addEventListener("submit", function (event) {
      event.preventDefault();
      api("/api/categories", { method: "POST", json: read(event.currentTarget) }).then(reload).catch(showError);
    });
  }

  function addBlock(type) {
    var form = document.querySelector("#publication");
    if (form) Object.assign(draft, read(form));
    var text = window.prompt("Текст") || "";
    if (type === "divider") draft.blocks.push({ type: "divider" });
    else if (type === "list") draft.blocks.push({ type: "list", ordered: false, items: text.split("\n").filter(Boolean) });
    else if (type === "link") draft.blocks.push({ type: "link", href: window.prompt("HTTPS-ссылка") || "", label: text });
    else if (type === "image") draft.blocks.push({ type: "image", key: text, alt: window.prompt("Подпись") || "" });
    else if (type === "heading") draft.blocks.push({ type: "heading", level: 2, text: text });
    else draft.blocks.push({ type: type, text: text });
    render();
  }

  function currentPublication(status) {
    return Object.assign({}, draft, read(document.querySelector("#publication")), { status: status, blocks: draft.blocks });
  }

  function savePublication(status) {
    var body = currentPublication(status);
    if (!String(body.title || "").trim() || !String(body.summary || "").trim()) {
      showError(new Error("Нужны заголовок и описание."));
      return;
    }
    if (!String(body.slug || "").trim()) {
      // Backend transliterates, but keep the field visible for the operator.
      body.slug = "";
    }
    if (body.sourceUrl) body.sourceUrl = String(body.sourceUrl).trim();
    if (body.coverKey) body.coverKey = String(body.coverKey).trim();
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

  function renderStats() {
    panel.innerHTML = '<p class="notice">Только просмотры страниц этого сайта. Внешние просмотры VC.ru, Telegram и VK сюда не входят.</p><p class="notice">Нужны таблицы из schema/d1-engagement.sql.</p>';
    api("/api/stats?days=30").then(function (result) {
      var popular = (result.popular || []).map(function (item) {
        return '<article class="admin-card"><h3>' + escapeText(item.path) + '</h3><p class="status">' + escapeText(String(item.views)) + " просмотров за период</p></article>";
      }).join("") || '<p class="notice">Пока нет данных.</p>';
      panel.innerHTML = '<p class="notice">Метрика: site_views. Период с ' + escapeText(result.fromDay || "") + ".</p>"
        + "<p>Всего: " + escapeText(String(result.total || 0)) + "</p>"
        + '<h2>Популярные пути</h2>' + popular;
    }).catch(showError);
  }

  function renderComments() {
    panel.innerHTML = '<p class="notice">Комментарии сайта проходят модерацию перед публикацией. Регистрация пользователей не требуется.</p>';
    api("/api/comments?status=pending").then(function (result) {
      var rows = (result.comments || []).map(function (item) {
        return '<article class="admin-card" data-id="' + escapeAttr(item.id) + '">'
          + "<h3>" + escapeText(item.author_name) + "</h3>"
          + '<p class="status">' + escapeText(item.publication_id) + " · " + escapeText(item.created_at) + "</p>"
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
    }).catch(showError);
  }

  function renderMedia() {
    panel.innerHTML = '<form class="editor" id="upload"><label>Обложка<input type="file" accept="image/png,image/jpeg,image/webp" name="file"></label><div class="admin-actions"><button type="submit">Загрузить</button></div></form><p class="notice">После загрузки скопируйте ключ в поле обложки публикации.</p><p id="uploaded"></p>';
    document.querySelector("#upload").addEventListener("submit", function (event) {
      event.preventDefault();
      var data = new FormData(event.currentTarget);
      api("/api/media", { method: "POST", body: data, headers: {} }).then(function (result) {
        document.querySelector("#uploaded").textContent = result.id;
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
    var password = event.currentTarget.password.value;
    api("/api/login", { method: "POST", json: { password: password } }).then(function (result) {
      event.currentTarget.reset();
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
