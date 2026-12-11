(function () {
  "use strict";

  var root = document.querySelector("[data-studio-hash]");
  if (!root) return;
  var status = root.querySelector("[data-hash-status]");
  var upgrades = root.querySelector("[data-hash-upgrades]");

  function format(value) {
    return new Intl.NumberFormat("ru-RU").format(Number(value || 0));
  }

  function text(value) {
    return String(value == null ? "" : value).replace(/[&<>"]/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[char];
    });
  }

  function nonce() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return "00000000-0000-4000-8000-" + String(Date.now()).padStart(12, "0").slice(-12);
  }

  function setStatus(message, isError) {
    if (!status) return;
    status.hidden = !message;
    status.textContent = message || "";
    status.className = isError ? "error" : "notice";
  }

  function paint(state) {
    root.querySelector("[data-hash-global]").textContent = format(state.globalBalance);
    root.querySelector("[data-hash-balance]").textContent = format(state.balance);
    root.querySelector("[data-hash-power]").textContent = format(state.clickPower);
    root.querySelector("[data-hash-level]").textContent = format(state.level);
    if (!upgrades) return;
    var items = Array.isArray(state.upgrades) ? state.upgrades : [];
    upgrades.innerHTML = items.map(function (item) {
      var cost = item.cost == null ? "недоступно" : format(item.cost) + " SH";
      var next = item.nextClickPower == null ? "недоступно" : format(item.nextClickPower) + " SH";
      var disabled = item.cost == null || Number(state.balance) < Number(item.cost);
      return '<article class="hash-upgrade">'
        + '<p class="kicker">' + text(item.title) + '</p>'
        + '<p>' + text(item.effect) + '</p>'
        + '<dl>'
        + '<div><dt>Сейчас</dt><dd>' + text(format(item.clickPower)) + ' SH за клик</dd></div>'
        + '<div><dt>После покупки</dt><dd>' + text(next) + ' за клик</dd></div>'
        + '<div><dt>Уровень</dt><dd>' + text(format(item.level)) + '</dd></div>'
        + '<div><dt>Стоимость</dt><dd data-hash-cost>' + text(cost) + '</dd></div>'
        + '</dl>'
        + '<button type="button" class="btn" data-hash-upgrade' + (disabled ? ' disabled' : '') + '>Купить</button>'
        + '</article>';
    }).join("");
    var button = upgrades.querySelector("[data-hash-upgrade]");
    if (button) {
      button.addEventListener("click", function () {
        act("/api/studio-hash/upgrade");
      });
    }
  }

  function load() {
    return fetch("/api/studio-hash", { credentials: "same-origin" }).then(function (response) {
      return response.json().then(function (body) {
        if (!response.ok) throw new Error((body && body.error) || "Studio Hash недоступен");
        return body;
      });
    }).then(function (body) {
      paint(body);
      setStatus("", false);
    }).catch(function (error) {
      setStatus(error.message || "Не удалось загрузить баланс", true);
    });
  }

  function act(path) {
    setStatus("", false);
    return fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-PSD-Request": "1" },
      body: JSON.stringify({ nonce: nonce() })
    }).then(function (response) {
      return response.json().then(function (body) {
        if (body && typeof body.balance === "number") paint(body);
        if (!response.ok) throw new Error((body && body.error) || "Операция не выполнена");
        return body;
      });
    }).catch(function (error) {
      setStatus(error.message || "Ошибка", true);
    });
  }

  root.querySelector("[data-hash-click]").addEventListener("click", function () {
    act("/api/studio-hash/click");
  });
  load();
})();
