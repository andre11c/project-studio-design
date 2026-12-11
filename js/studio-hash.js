(function () {
  "use strict";

  var root = document.querySelector("[data-studio-hash]");
  if (!root) return;
  var status = root.querySelector("[data-hash-status]");
  var upgradeStatus = root.querySelector("[data-hash-upgrade-status]");
  var upgrades = root.querySelector("[data-hash-upgrades]");
  var refresh = root.querySelector("[data-hash-refresh]");
  var clickButton = root.querySelector("[data-hash-click]");
  var serverState = null;
  var busy = false;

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

  function offer() {
    var items = serverState && Array.isArray(serverState.upgrades) ? serverState.upgrades : [];
    return items.find(function (item) { return item && item.id === "click-power"; }) || null;
  }

  function setLine(node, message, isError) {
    if (!node) return;
    node.hidden = !message;
    node.textContent = message || "";
    node.className = isError ? "error" : "notice";
  }

  function phase() {
    return root.getAttribute("data-hash-phase") || "loading";
  }

  function setPhase(next) {
    root.setAttribute("data-hash-phase", next);
    root.setAttribute("aria-busy", next === "loading" || next === "buying" || next === "clicking" ? "true" : "false");
  }

  function money(value, suffix) {
    if (typeof value !== "number") return "нет данных";
    return format(value) + suffix;
  }

  function syncControls() {
    var current = phase();
    var item = offer();
    var affordable = !!(item && item.id === "click-power" && item.affordable === true);
    var locked = busy || current === "loading" || current === "stale" || (current === "error" && !serverState);
    if (clickButton) {
      clickButton.disabled = locked;
      clickButton.textContent = current === "clicking" ? "Начисление…" : "Начислить SH";
      clickButton.setAttribute("aria-busy", current === "clicking" ? "true" : "false");
    }
    if (refresh) {
      refresh.hidden = !(current === "stale" || (current === "error" && !serverState));
      refresh.disabled = busy;
    }
    var button = upgrades && upgrades.querySelector("[data-hash-upgrade]");
    var card = upgrades && upgrades.querySelector(".hash-upgrade");
    if (card) card.setAttribute("data-buying", current === "buying" ? "true" : "false");
    if (!button) return;
    button.disabled = locked || current === "buying" || !affordable;
    button.textContent = current === "buying" ? "Покупка…" : "Купить";
    button.setAttribute("aria-busy", current === "buying" ? "true" : "false");
  }

  function paint(state) {
    if (!state || typeof state.balance !== "number") return false;
    serverState = state;
    root.querySelector("[data-hash-global]").textContent = format(state.globalBalance);
    root.querySelector("[data-hash-balance]").textContent = format(state.balance);
    root.querySelector("[data-hash-power]").textContent = format(state.clickPower);
    root.querySelector("[data-hash-level]").textContent = format(state.level);
    if (!upgrades) return true;
    var items = Array.isArray(state.upgrades) ? state.upgrades : [];
    if (!items.length) {
      upgrades.innerHTML = '<article class="hash-upgrade" data-affordable="no"><p class="kicker">Улучшение</p><p>Сервер не прислал список улучшений.</p></article>';
      return true;
    }
    upgrades.innerHTML = items.map(function (item) {
      var known = item && item.id === "click-power";
      var affordable = known && item.affordable === true;
      var label = !known ? "Нет покупки" : (item.cost == null ? "Недоступно" : (affordable ? "Можно купить" : "Недостаточно SH"));
      var rows = ""
        + '<div><dt>Сейчас</dt><dd>' + text(money(item.clickPower, " SH")) + '</dd></div>'
        + '<div><dt>После покупки</dt><dd>' + text(money(item.nextClickPower, " SH")) + '</dd></div>'
        + '<div><dt>Стоимость</dt><dd data-hash-cost>' + text(money(item.cost, " SH")) + '</dd></div>'
        + '<div><dt>Ваш баланс</dt><dd>' + text(money(item.balance, " SH")) + '</dd></div>';
      if (typeof item.shortfall === "number" && item.shortfall > 0) {
        rows += '<div><dt>Не хватает</dt><dd data-hash-shortfall>' + text(money(item.shortfall, " SH")) + '</dd></div>';
      }
      return '<article class="hash-upgrade" data-upgrade-id="' + text(item && item.id) + '" data-affordable="' + (affordable ? "yes" : "no") + '">'
        + '<div class="hash-upgrade__head"><h3>' + text(item && item.title) + '</h3><p class="kicker">' + text(label) + '</p></div>'
        + '<p>' + text(item && item.effect) + '</p>'
        + '<dl>' + rows + '</dl>'
        + (known ? '<button type="button" class="btn" data-hash-upgrade>Купить</button>' : '')
        + '</article>';
    }).join("");
    return true;
  }

  function describe(item) {
    if (!item || item.affordable !== true && item.affordable !== false) {
      return "Условия покупки не пришли с сервера. Данные требуют обновления.";
    }
    if (item.cost == null) return "Дальнейшее улучшение сейчас недоступно.";
    if (item.affordable === true) {
      return "SH достаточно для покупки. Стоимость следующего уровня — " + format(item.cost) + " SH.";
    }
    if (typeof item.shortfall === "number") {
      return "Недостаточно SH для покупки. Не хватает " + format(item.shortfall) + " SH.";
    }
    return "Недостаточно SH для покупки.";
  }

  function showReady(message) {
    setPhase("ready");
    setLine(status, message || "Каталог загружен.", false);
    setLine(upgradeStatus, describe(offer()), false);
    syncControls();
  }

  function markStale(message) {
    setPhase("stale");
    setLine(status, message, true);
    setLine(upgradeStatus, message, true);
    syncControls();
  }

  function readResponse(response) {
    return response.json().then(function (body) {
      return { response: response, body: body };
    }, function () {
      return { response: response, body: null };
    });
  }

  function post(path) {
    return fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-PSD-Request": "1" },
      body: JSON.stringify({ nonce: nonce() })
    }).then(readResponse);
  }

  function applyServer(body) {
    return body && typeof body.balance === "number" && paint(body);
  }

  function load() {
    if (busy) return Promise.resolve();
    busy = true;
    setPhase("loading");
    setLine(status, "Загружаем каталог.", false);
    setLine(upgradeStatus, "Загружаем условия покупки.", false);
    syncControls();
    return fetch("/api/studio-hash", { credentials: "same-origin" }).then(readResponse).then(function (result) {
      busy = false;
      var body = result.body;
      if (!result.response.ok || !applyServer(body)) {
        if (serverState) markStale((body && body.error) || "Данные требуют обновления. Не удалось загрузить каталог.");
        else {
          setPhase("error");
          setLine(status, (body && body.error) || "Не удалось загрузить каталог.", true);
          setLine(upgradeStatus, "Условия покупки не получены.", true);
          syncControls();
        }
        return;
      }
      showReady("Каталог загружен.");
    }).catch(function () {
      busy = false;
      if (serverState) markStale("Данные требуют обновления. Не удалось загрузить каталог. Баланс на экране не менялся.");
      else {
        setPhase("error");
        setLine(status, "Не удалось загрузить каталог.", true);
        setLine(upgradeStatus, "Условия покупки не получены.", true);
        syncControls();
      }
    });
  }

  function click() {
    if (busy || phase() === "loading" || phase() === "stale") return;
    busy = true;
    setPhase("clicking");
    setLine(status, "Начисление выполняется. Ждём подтверждение сервера.", false);
    syncControls();
    post("/api/studio-hash/click").then(function (result) {
      busy = false;
      var body = result.body;
      var painted = applyServer(body);
      if (!result.response.ok || !painted) {
        if (!painted) markStale("Данные требуют обновления. Начисление не подтверждено. Баланс на экране не менялся.");
        else {
          setPhase("ready");
          setLine(status, (body && body.error) || "Начисление не выполнено.", true);
          setLine(upgradeStatus, describe(offer()), false);
          syncControls();
        }
        return;
      }
      if (typeof body.awarded === "number") showReady("Начислено " + format(body.awarded) + " SH.");
      else showReady("Сервер подтвердил текущий баланс. Повторный запрос не начислил SH.");
    }).catch(function () {
      busy = false;
      markStale("Данные требуют обновления. Начисление не подтверждено. Баланс на экране не менялся.");
    });
  }

  function buy() {
    if (busy || phase() === "loading" || phase() === "stale" || phase() === "buying") return;
    var item = offer();
    if (!item || item.id !== "click-power" || item.affordable !== true) return;
    busy = true;
    setPhase("buying");
    setLine(upgradeStatus, "Покупка выполняется. Ждём подтверждение сервера.", false);
    syncControls();
    post("/api/studio-hash/upgrade").then(function (result) {
      busy = false;
      var body = result.body;
      var painted = applyServer(body);
      if (!painted) {
        markStale("Данные требуют обновления. Покупка не подтверждена. Баланс и мощность на экране не менялись.");
        return;
      }
      if (!result.response.ok) {
        var problem = (body && body.error) || "Покупка не выполнена.";
        if (result.response.status === 400) {
          setPhase("ready");
          setLine(status, "Каталог показывает последние данные сервера.", false);
          setLine(upgradeStatus, describe(offer()), false);
          syncControls();
          return;
        }
        if (result.response.status === 409) {
          setPhase("ready");
          setLine(status, "Данные каталога обновлены по ответу сервера.", false);
          setLine(upgradeStatus, problem + " Покупка не применена.", true);
          syncControls();
          return;
        }
        setPhase("error");
        setLine(upgradeStatus, problem + " Покупка не выполнена.", true);
        setLine(status, "Каталог показывает последние данные сервера.", false);
        syncControls();
        return;
      }
      if (typeof body.spent !== "number") {
        showReady("Сервер подтвердил текущие данные. Повторный запрос не списал SH и не повысил мощность.");
        return;
      }
      setPhase("bought");
      setLine(status, "Каталог обновлён по ответу сервера.", false);
      setLine(upgradeStatus, "Покупка подтверждена. Списано " + format(body.spent) + " SH. Баланс " + format(body.balance) + " SH. Мощность клика теперь " + format(body.clickPower) + " SH. Следующее улучшение стоит " + (body.upgradeCost == null ? "недоступно" : format(body.upgradeCost) + " SH") + ".", false);
      syncControls();
    }).catch(function () {
      busy = false;
      markStale("Данные требуют обновления. Покупка не подтверждена. Баланс и мощность на экране не менялись.");
    });
  }

  if (clickButton) clickButton.addEventListener("click", click);
  if (refresh) refresh.addEventListener("click", function () {
    if (busy) return;
    busy = false;
    load();
  });
  if (upgrades) upgrades.addEventListener("click", function (event) {
    var button = event.target.closest("[data-hash-upgrade]");
    if (!button || button.disabled) return;
    buy();
  });
  load();
})();
