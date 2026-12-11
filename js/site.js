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
  }

  if (filters) {
    filters.addEventListener("click", function (event) {
      var button = event.target.closest("button[data-filter]");
      if (!button) return;
      activeFilter = button.getAttribute("data-filter") || "all";
      filters.querySelectorAll("button").forEach(function (item) {
        item.setAttribute("aria-pressed", item === button ? "true" : "false");
      });
      applyPublicationFilters();
    });
  }

  if (searchInput) {
    searchInput.addEventListener("input", function () {
      activeQuery = String(searchInput.value || "").trim().toLowerCase();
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

  var commentsRoot = document.querySelector("[data-comments]");
  if (commentsRoot) {
    var publicationId = commentsRoot.getAttribute("data-publication-id") || "";
    var list = commentsRoot.querySelector("[data-comments-list]");
    var form = commentsRoot.querySelector("[data-comments-form]");
    var status = commentsRoot.querySelector("[data-comments-status]");

    function setStatus(message, isError) {
      if (!status) return;
      status.hidden = !message;
      status.textContent = message || "";
      status.className = isError ? "error" : "notice";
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
          ? rows.map(function (item) {
            return "<article><p class=\"meta\"><strong>" + escapeHtml(item.author_name) + "</strong> · "
              + escapeHtml(item.created_at || "") + "</p><p>" + escapeHtml(item.body) + "</p></article>";
          }).join("")
          : "<p class=\"notice\">Пока нет одобренных комментариев.</p>";
      }).catch(function () {
        list.innerHTML = "<p class=\"notice\">Комментарии временно недоступны.</p>";
      });
    }

    loadComments();

    if (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var data = new FormData(form);
        fetch("/api/comments", {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            "X-PSD-Request": "1"
          },
          body: JSON.stringify({
            publicationId: publicationId,
            authorName: data.get("authorName") || "",
            body: data.get("body") || "",
            website: data.get("website") || ""
          })
        }).then(function (response) {
          return response.json().then(function (body) {
            if (!response.ok) throw new Error((body && body.error) || "Не удалось отправить");
            return body;
          });
        }).then(function (body) {
          form.reset();
          setStatus((body && body.message) || "Комментарий отправлен на модерацию.", false);
          loadComments();
        }).catch(function (error) {
          setStatus(error.message || "Ошибка отправки", true);
        });
      });
    }
  }
})();
