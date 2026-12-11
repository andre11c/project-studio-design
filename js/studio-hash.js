(function () {
  "use strict";

  var root = document.querySelector("[data-studio-hash]");
  if (!root) return;
  var status = root.querySelector("[data-hash-status]");

  function format(value) {
    return new Intl.NumberFormat("ru-RU").format(Number(value || 0));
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
    var cost = root.querySelector("[data-hash-cost]");
    cost.textContent = state.upgradeCost == null ? "недоступно" : format(state.upgradeCost) + " SH";
    var upgrade = root.querySelector("[data-hash-upgrade]");
    if (upgrade) upgrade.disabled = state.upgradeCost == null || Number(state.balance) < Number(state.upgradeCost);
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
  root.querySelector("[data-hash-upgrade]").addEventListener("click", function () {
    act("/api/studio-hash/upgrade");
  });
  load();
})();
