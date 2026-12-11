(function () {
  "use strict";

  var root = document.documentElement;
  var toggle = document.querySelector("[data-theme-toggle]");
  var menu = document.querySelector("[data-menu]");
  var nav = document.querySelector("[data-nav]");
  var desktop = window.matchMedia("(min-width: 1081px)");

  function currentTheme() {
    return root.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function applyTheme(theme) {
    if (theme === "dark") root.setAttribute("data-theme", "dark");
    else root.removeAttribute("data-theme");
    var dark = theme === "dark";
    if (toggle) {
      toggle.setAttribute("aria-pressed", dark ? "true" : "false");
      toggle.setAttribute("aria-label", dark ? "Включить светлую тему" : "Включить тёмную тему");
      toggle.textContent = dark ? "Светлая" : "Тёмная";
    }
    var color = document.querySelector('meta[name="theme-color"]');
    if (color) color.setAttribute("content", dark ? "#111317" : "#f7f8fa");
  }

  applyTheme(currentTheme());

  var hashTotal = document.querySelector("[data-studio-hash-total]");
  if (hashTotal) {
    fetch("/api/studio-hash", { credentials: "same-origin" }).then(function (response) {
      return response.json();
    }).then(function (body) {
      if (!body || typeof body.globalBalance !== "number") return;
      hashTotal.textContent = new Intl.NumberFormat("ru-RU").format(body.globalBalance) + " SH";
    }).catch(function () {
      hashTotal.textContent = "Баланс временно недоступен";
    });
  }

  if (toggle) {
    toggle.addEventListener("click", function () {
      var next = currentTheme() === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("psd-theme", next);
      } catch (error) {
        /* Storage can be unavailable. The theme still changes for this view. */
      }
      applyTheme(next);
    });
  }

  function closeMenu() {
    if (!nav || !menu) return;
    nav.removeAttribute("data-open");
    menu.setAttribute("aria-expanded", "false");
    menu.setAttribute("aria-label", "Открыть меню");
  }

  function openMenu() {
    if (!nav || !menu) return;
    nav.setAttribute("data-open", "true");
    menu.setAttribute("aria-expanded", "true");
    menu.setAttribute("aria-label", "Закрыть меню");
    var first = nav.querySelector("a");
    if (first) first.focus();
  }

  function syncNav() {
    if (!nav || !menu) return;
    if (desktop.matches) {
      nav.removeAttribute("data-open");
      menu.setAttribute("aria-expanded", "false");
      menu.setAttribute("aria-label", "Открыть меню");
    }
  }

  if (menu && nav) {
    menu.addEventListener("click", function () {
      if (nav.getAttribute("data-open") === "true") closeMenu();
      else openMenu();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && nav.getAttribute("data-open") === "true") {
        closeMenu();
        menu.focus();
      }
    });
    nav.addEventListener("click", function (event) {
      if (event.target.closest("a")) window.setTimeout(closeMenu, 0);
    });
    if (typeof desktop.addEventListener === "function") desktop.addEventListener("change", syncNav);
    else if (typeof desktop.addListener === "function") desktop.addListener(syncNav);
    menu.setAttribute("aria-label", "Открыть меню");
    syncNav();
  }

  var filters = document.querySelector("[data-filters]");
  var searchInput = document.querySelector("[data-pub-search]");
  var emptyFilter = document.querySelector("[data-pub-empty]");
  var activeFilter = "all";
  var activeQuery = "";
  var displayQuery = "";
  var publicationFiltersTouched = false;

  function readPublicationParams() {
    try {
      var params = new URLSearchParams(window.location.search || "");
      activeFilter = params.get("category") || "all";
      displayQuery = String(params.get("q") || "").trim();
      activeQuery = displayQuery.toLowerCase();
    } catch (error) {
      activeFilter = "all";
      displayQuery = "";
      activeQuery = "";
    }
  }

  function writePublicationParams() {
    if (!publicationFiltersTouched || (!filters && !searchInput)) return;
    try {
      var url = new URL(window.location.href);
      if (activeFilter && activeFilter !== "all") url.searchParams.set("category", activeFilter);
      else url.searchParams.delete("category");
      if (displayQuery) url.searchParams.set("q", displayQuery);
      else url.searchParams.delete("q");
      var next = url.pathname + (url.searchParams.toString() ? "?" + url.searchParams.toString() : "") + url.hash;
      window.history.replaceState({}, "", next);
    } catch (error) {
      /* history can be unavailable */
    }
  }

  function applyPublicationFilters() {
    var visible = 0;
    document.querySelectorAll("[data-entries] .entry, .entries .entry").forEach(function (entry) {
      var categoryOk = activeFilter === "all" || entry.getAttribute("data-category") === activeFilter;
      var hay = (entry.getAttribute("data-search") || entry.textContent || "").toLowerCase();
      var queryOk = !activeQuery || hay.indexOf(activeQuery) >= 0;
      var show = categoryOk && queryOk;
      entry.hidden = !show;
      if (show) visible += 1;
    });
    if (emptyFilter) emptyFilter.hidden = visible !== 0;
    writePublicationParams();
  }

  function syncPublicationFiltersFromUrl() {
    if (!filters && !searchInput) return;
    readPublicationParams();
    if (searchInput) searchInput.value = displayQuery;
    if (filters) {
      var selected = filters.querySelector('button[data-filter="' + activeFilter + '"]') || filters.querySelector('button[data-filter="all"]');
      filters.querySelectorAll("button").forEach(function (item) {
        item.setAttribute("aria-pressed", item === selected ? "true" : "false");
      });
      if (!filters.querySelector('button[data-filter="' + activeFilter + '"]')) activeFilter = "all";
    }
    applyPublicationFilters();
  }

  if (filters || searchInput) {
    syncPublicationFiltersFromUrl();
    window.addEventListener("pageshow", function () {
      publicationFiltersTouched = false;
      syncPublicationFiltersFromUrl();
    });
  }

  if (filters) {
    filters.addEventListener("click", function (event) {
      var button = event.target.closest("button[data-filter]");
      if (!button) return;
      publicationFiltersTouched = true;
      activeFilter = button.getAttribute("data-filter") || "all";
      filters.querySelectorAll("button").forEach(function (item) {
        item.setAttribute("aria-pressed", item === button ? "true" : "false");
      });
      applyPublicationFilters();
    });
  }

  if (searchInput) {
    searchInput.addEventListener("input", function () {
      publicationFiltersTouched = true;
      displayQuery = String(searchInput.value || "").trim();
      activeQuery = displayQuery.toLowerCase();
      applyPublicationFilters();
    });
  }

  // Site-only page view beacon (not external VC.ru/Telegram/VK stats).
  try {
    var viewPath = window.location.pathname || "/";
    if (viewPath.indexOf("/admin") !== 0 && viewPath.indexOf("/api") !== 0) {
      fetch("/api/views", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-PSD-Request": "1"
        },
        body: JSON.stringify({ path: viewPath })
      }).catch(function () { /* analytics must not block the page */ });
    }
  } catch (error) {
    /* ignore */
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatCommentDate(value) {
    if (!value) return "";
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    try {
      return new Intl.DateTimeFormat("ru-RU", {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      }).format(date);
    } catch (error) {
      return date.toLocaleString("ru-RU");
    }
  }

  var commentsRoot = document.querySelector("[data-comments]");
  if (commentsRoot) {
    var publicationId = commentsRoot.getAttribute("data-publication-id") || "";
    var list = commentsRoot.querySelector("[data-comments-list]");
    var form = commentsRoot.querySelector("[data-comments-form]");
    var status = commentsRoot.querySelector("[data-comments-status]");
    var parentInput = commentsRoot.querySelector("[data-comment-parent]");
    var replyHint = commentsRoot.querySelector("[data-reply-hint]");
    var replyCancel = commentsRoot.querySelector("[data-reply-cancel]");

    function setStatus(message, isError) {
      if (!status) return;
      status.hidden = !message;
      status.textContent = message || "";
      status.className = isError ? "error" : "notice";
    }

    function clearReplyTarget() {
      if (parentInput) parentInput.value = "";
      if (replyHint) {
        replyHint.hidden = true;
        replyHint.textContent = "";
      }
      if (replyCancel) replyCancel.hidden = true;
    }

    function setReplyTarget(id, authorName) {
      if (!parentInput) return;
      parentInput.value = id || "";
      if (replyHint) {
        replyHint.hidden = false;
        replyHint.textContent = "Ответ для " + (authorName || "комментария");
      }
      if (replyCancel) replyCancel.hidden = false;
      if (form && form.querySelector("textarea[name='body']")) {
        form.querySelector("textarea[name='body']").focus();
      }
    }

    function renderCommentArticle(item, depth) {
      var indent = depth > 0 ? " comment--reply" : "";
      return "<article class=\"comment" + indent + "\" data-comment-id=\"" + escapeHtml(item.id) + "\">"
        + "<p class=\"meta\"><strong>" + escapeHtml(item.author_name) + "</strong> · "
        + "<time datetime=\"" + escapeHtml(item.created_at || "") + "\">" + escapeHtml(formatCommentDate(item.created_at)) + "</time></p>"
        + "<p>" + escapeHtml(item.body) + "</p>"
        + "<p class=\"comment__actions\"><button type=\"button\" class=\"text-link\" data-reply-to=\"" + escapeHtml(item.id) + "\" data-reply-author=\"" + escapeHtml(item.author_name || "") + "\">Ответить</button></p>"
        + "</article>";
    }

    function buildCommentTree(rows) {
      var byParent = {};
      var roots = [];
      rows.forEach(function (item) {
        var parent = item.parent_id || "";
        if (!parent) {
          roots.push(item);
          return;
        }
        if (!byParent[parent]) byParent[parent] = [];
        byParent[parent].push(item);
      });
      var html = "";
      function walk(nodes, depth) {
        nodes.forEach(function (item) {
          html += renderCommentArticle(item, depth);
          var children = byParent[item.id] || [];
          if (children.length) walk(children, Math.min(depth + 1, 2));
        });
      }
      // Orphans (parent missing from approved set) stay visible as roots.
      rows.forEach(function (item) {
        if (!item.parent_id) return;
        var parentExists = rows.some(function (row) { return row.id === item.parent_id; });
        if (!parentExists && roots.indexOf(item) < 0) roots.push(item);
      });
      walk(roots, 0);
      return html;
    }

    function loadComments() {
      if (!publicationId || !list) return;
      fetch("/api/comments?publicationId=" + encodeURIComponent(publicationId), {
        credentials: "same-origin"
      }).then(function (response) {
        return response.json().then(function (body) {
          if (!response.ok) throw new Error((body && body.error) || "Не удалось загрузить комментарии");
          return body;
        });
      }).then(function (body) {
        var rows = body.comments || [];
        list.innerHTML = rows.length
          ? buildCommentTree(rows)
          : "<p class=\"notice\">Пока нет одобренных комментариев.</p>";
        list.querySelectorAll("[data-reply-to]").forEach(function (button) {
          button.addEventListener("click", function () {
            setReplyTarget(button.getAttribute("data-reply-to"), button.getAttribute("data-reply-author"));
          });
        });
      }).catch(function () {
        list.innerHTML = "<p class=\"notice\">Комментарии временно недоступны.</p>";
      });
    }

    loadComments();

    if (replyCancel) {
      replyCancel.addEventListener("click", function () {
        clearReplyTarget();
      });
    }

    if (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var data = new FormData(form);
        var payload = {
          publicationId: publicationId,
          authorName: data.get("authorName") || "",
          body: data.get("body") || "",
          website: data.get("website") || ""
        };
        var parentId = String(data.get("parentId") || "").trim();
        if (parentId) payload.parentId = parentId;
        fetch("/api/comments", {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            "X-PSD-Request": "1"
          },
          body: JSON.stringify(payload)
        }).then(function (response) {
          return response.json().then(function (body) {
            if (!response.ok) throw new Error((body && body.error) || "Не удалось отправить");
            return body;
          });
        }).then(function (body) {
          form.reset();
          clearReplyTarget();
          setStatus((body && body.message) || "Комментарий отправлен на модерацию.", false);
          loadComments();
        }).catch(function (error) {
          setStatus(error.message || "Ошибка отправки", true);
        });
      });
    }
  }
})();
