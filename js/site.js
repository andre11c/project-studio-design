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
  var entries = document.querySelectorAll("[data-category]");
  if (filters && entries.length) {
    filters.addEventListener("click", function (event) {
      var button = event.target.closest("button[data-filter]");
      if (!button) return;
      var value = button.getAttribute("data-filter");
      filters.querySelectorAll("button").forEach(function (item) {
        item.setAttribute("aria-pressed", item === button ? "true" : "false");
      });
      entries.forEach(function (entry) {
        var show = value === "all" || entry.getAttribute("data-category") === value;
        entry.hidden = !show;
      });
    });
  }
})();
