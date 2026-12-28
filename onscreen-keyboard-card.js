// Lovelace On-Screen Keyboard
//
// A page-level on-screen keyboard for Home Assistant dashboards on screens without a
// physical keyboard: wall displays, kiosks, information boards. No dependencies, no
// build step - a single JS file loaded as a dashboard resource.
//
// Unlike OS-level virtual keyboards (onboard, matchbox-keyboard, etc.), which depend on
// the browser exposing a full accessibility tree (constant per-frame rendering cost, and
// unreliable in practice across Chromium versions and kiosk setups), this works purely
// through DOM focus events and only does anything while a text field has focus.
//
// Install: add as a dashboard resource (Marketplace, or by hand under Settings ->
// Dashboards -> Resources, type: JavaScript Module). It then works on any <input> or
// <textarea>, including inside other cards' shadow DOM and inside dialogs. Each screen
// can be set with ?keyboard=on|off|auto or with the card custom:onscreen-keyboard-card.
(function () {
  "use strict";

  const VERSION = "1.1.0";
  if (window.__lovelaceOsk) return; // guard against double-loading
  const KB_ID = "lovelace-osk";
  if (document.getElementById(KB_ID)) { // a copy older than 1.1.0 got here first
    console.warn("onscreen-keyboard-card: an older copy is loaded too; remove its dashboard resource.");
    return;
  }
  window.__lovelaceOsk = VERSION;

  const CONFIG_KEY = KB_ID + "-config";
  const CHANGED = KB_ID + "-changed";
  const CARD = "onscreen-keyboard-card";
  const DOCS = "https://github.com/tekbren/lovelace-onscreen-keyboard-card";

  // ---- Settings of this browser --------------------------------------------------------

  const unsaved = {}; // used only when storage is blocked
  function read(key) {
    if (key in unsaved) return unsaved[key];
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function write(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      delete unsaved[key];
    } catch (e) { unsaved[key] = value; }
  }

  function storedConfig() {
    try {
      const parsed = JSON.parse(read(CONFIG_KEY));
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (e) { return {}; }
  }
  function size(value, fallback) { return value >= 20 && value <= 200 ? Number(value) : fallback; }
  function layout(rows, fallback) {
    const ok = Array.isArray(rows) && rows.length && rows.every((row) =>
      Array.isArray(row) && row.length && row.every((k) => typeof k === "string" && k));
    return ok ? rows : fallback;
  }

  const ALPHA = [
    ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
    ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
    ["⇧", "z", "x", "c", "v", "b", "n", "m", "⌫"],
    ["123", ",", "SPACE", ".", "⏎"]
  ];
  const NUMERIC = [
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
    ["-", "/", ":", ";", "(", ")", "$", "&", "@", '"'],
    ["#", "+", "=", "?", "!", "'", "⌫"],
    ["ABC", ",", "SPACE", ".", "⏎"]
  ];

  function settings() {
    const c = storedConfig();
    return {
      keyHeight: size(c.keyHeight, 74),
      fontSize: size(c.fontSize, 30),
      autoCapitalise: c.autoCapitalise !== false,
      rows: layout(c.rows, ALPHA),
      numericRows: layout(c.numericRows, NUMERIC)
    };
  }

  // ---- Should this screen have a keyboard? ---------------------------------------------

  // The resource loads for every device that opens Home Assistant. Automatic means: a touch
  // screen, on a device that does not bring a keyboard of its own. No web API reports that
  // second part, so it is the one place where the browser's name is used.
  function detect() {
    const stored = read(KB_ID);
    const mode = stored === "on" || stored === "off" ? stored : "auto";
    const touchPoints = navigator.maxTouchPoints || 0;
    const coarse = !!(window.matchMedia && window.matchMedia("(any-pointer: coarse)").matches);
    const touch = touchPoints > 0 || coarse;
    const ownKeyboard = /Android|iPhone|iPad|iPod|Mobile|Macintosh/.test(navigator.userAgent);
    let on, reason;
    if (mode !== "auto") {
      on = mode === "on";
      reason = on ? "turned on for this screen" : "turned off for this screen";
    } else if (ownKeyboard) {
      on = false;
      reason = "a phone, tablet or Mac, which normally has its own keyboard";
    } else {
      on = touch;
      reason = touch ? "a touch screen with no keyboard of its own expected" : "no touch screen found";
    }
    return { mode, on, reason, touchPoints, coarse, ownKeyboard };
  }

  // ?keyboard=on|off|auto sets this screen without a developer console.
  function applyAddress(address) {
    let value = null;
    try { value = new URL(address, location.href).searchParams.get("keyboard"); } catch (e) { return false; }
    value = (value || "").toLowerCase();
    if (value !== "on" && value !== "off" && value !== "auto") return false;
    write(KB_ID, value === "auto" ? null : value);
    return true;
  }
  // After a choice on the card, the parameter must not undo it at the next reload.
  function forgetAddressParameter() {
    const url = new URL(location.href);
    if (!url.searchParams.has("keyboard")) return;
    url.searchParams.delete("keyboard");
    history.replaceState(history.state, "", url.href);
  }

  // The resource can load after Home Assistant has moved to another address, so also look
  // at the address this page was first loaded with.
  if (!applyAddress(location.href)) {
    const first = window.performance && performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
    if (first) applyAddress(first.name);
  }

  // ---- The keyboard --------------------------------------------------------------------

  let enabled = false;
  let current = settings();
  let activeEl = null;
  let committed = "";      // value of the field at its last change event
  let editedByValue = false; // the fallback wrote the value, so the browser will not send change
  let hideTimer = null;
  let closeTimer = null;
  let shift = false;
  let numericMode = false;
  let host = null;         // created only on screens that use the keyboard
  let panel = null;
  let rowsContainer = null;
  let builtRows = null;
  let layer = null;        // the dialog or popover the keyboard is currently inside
  let lifted = null;       // a dialog moved up so the field stays visible

  // The real focused element, drilling through nested shadow roots - document.activeElement
  // only ever reports the outermost shadow host.
  function deepActiveElement() {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  function isTextInput(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toUpperCase();
    if (tag === "TEXTAREA") return !el.disabled && !el.readOnly;
    if (tag !== "INPUT") return false;
    const t = (el.type || "text").toLowerCase();
    // date and time fields have their own pickers; typing letters into them empties them
    const bad = ["button", "checkbox", "radio", "range", "color", "hidden", "submit", "file", "image", "reset",
      "date", "time", "datetime-local", "month", "week"];
    return bad.indexOf(t) === -1 && !el.disabled && !el.readOnly;
  }

  function fire(el, type) {
    el.dispatchEvent(new Event(type, { bubbles: true, composed: type === "input" }));
  }

  // Edit the field the way typing does, so the browser keeps unfinished numbers ("1.", "-"),
  // honours maxlength, deletes whole emoji and sends change when the field is left.
  // execCommand is deprecated but has no replacement; writing the value is the fallback.
  function edit(text) { // text null: delete
    const el = activeEl;
    if (!el) return;
    if (deepActiveElement() === el && document.execCommand) {
      let seen = false;
      const note = () => { seen = true; };
      el.addEventListener("beforeinput", note);
      el.addEventListener("input", note);
      const done = text === null ? document.execCommand("delete") : document.execCommand("insertText", false, text);
      el.removeEventListener("beforeinput", note);
      el.removeEventListener("input", note);
      if (done || seen) return;
    }
    writeValue(el, text);
  }

  function writeValue(el, text) {
    if (el.validity && el.validity.badInput) return; // writing would empty an unfinished number
    const value = el.value || "";
    let start = el.selectionStart;
    let end = el.selectionEnd;
    if (start == null) start = value.length;
    if (end == null) end = value.length;
    let head = value.slice(0, start);
    let insert = text || "";
    if (text === null && start === end) head = Array.from(head).slice(0, -1).join("");
    if (el.maxLength >= 0 && head.length + insert.length + value.length - end > el.maxLength) return;
    const next = head + insert + value.slice(end);
    if (next === value) return;
    el.value = next;
    if (el.value !== next) { el.value = value; return; } // the field type refused it
    const pos = head.length + insert.length;
    try { el.setSelectionRange(pos, pos); } catch (e) { /* not all input types support this */ }
    editedByValue = true;
    fire(el, "input");
  }

  function sendChange(el) {
    committed = el.value;
    editedByValue = false;
    fire(el, "change");
  }

  // What a real Enter does in a single-line field: change, then submit the form.
  function commitAndSubmit(el) {
    if (el.value !== committed) {
      const value = el.value;
      // The browser would send change again on leaving the field: swallow that one. In place
      // before ours is sent, because its handler may leave the field at once.
      const swallow = (e) => {
        if (!e.isTrusted) return;
        if (el.value === value) e.stopImmediatePropagation();
        stop();
      };
      const stop = () => {
        el.removeEventListener("change", swallow, true);
        el.removeEventListener("input", stop);
      };
      el.addEventListener("change", swallow, true);
      el.addEventListener("input", stop);
      sendChange(el);
    }
    const form = el.form;
    if (!form) return;
    const controls = Array.from(form.elements);
    const button = controls.find((c) => c.type === "submit" || c.type === "image");
    if (button) { if (!button.disabled) button.click(); }
    else if (form.requestSubmit && controls.filter(isTextInput).length === 1) form.requestSubmit();
  }

  function pressEnter() {
    const el = activeEl;
    if (!el) return;
    const opts = { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, composed: true, cancelable: true };
    if (el.dispatchEvent(new KeyboardEvent("keydown", opts))) {
      if (el.tagName === "TEXTAREA") { if (el === activeEl) edit("\n"); }
      else commitAndSubmit(el);
    }
    el.dispatchEvent(new KeyboardEvent("keyup", opts));
  }

  function keyLabel(k) {
    if (k === "SPACE") return "";
    return shift && k.length === 1 ? k.toUpperCase() : k;
  }

  function handleKey(k) {
    if (k === "⇧") { shift = !shift; render(); return; }
    if (k === "⌫") { edit(null); return; }
    if (k === "⏎") { pressEnter(); return; }
    if (k === "SPACE") { edit(" "); return; }
    if (k === "123") { numericMode = true; render(); return; }
    if (k === "ABC") { numericMode = false; render(); return; }
    edit(shift && k.length === 1 ? k.toUpperCase() : k);
    if (shift) { shift = false; render(); }
  }

  // Capital first letter in an empty field, but never where case matters.
  function wantsCapital(el) {
    if (!current.autoCapitalise || (el.value || "").length) return false;
    if (["password", "email", "url", "tel", "number"].indexOf(el.type) !== -1) return false;
    if (["email", "url", "tel", "numeric", "decimal"].indexOf(el.inputMode) !== -1) return false;
    if (/username|password|email/.test(el.getAttribute("autocomplete") || "")) return false;
    const cap = (el.getAttribute("autocapitalize") || el.autocapitalize || "").toLowerCase();
    return cap !== "none" && cap !== "off";
  }

  const STYLE = [
    // The host is only a carrier: as a popover it sits in the browser's top layer, above
    // dialogs and unaffected by their position or clipping. !important, because rules in the
    // dialog or page that holds it would otherwise win and squash the keyboard.
    ":host{position:fixed!important;inset:auto 0 0 0!important;width:100%!important;max-width:100%!important;",
    "min-width:0!important;height:auto!important;max-height:none!important;margin:0!important;padding:0!important;",
    "border:0!important;overflow:visible!important;background:transparent!important;transform:none!important;",
    "translate:none!important;opacity:1!important;pointer-events:none;z-index:2147483647!important;}",
    ":host(:popover-open),:host(:not([popover])){display:block!important;}",
    ".kb{box-sizing:border-box;width:100%;transform:translateY(100%);visibility:hidden;",
    "transition:transform .18s ease-out,visibility 0s linear .18s;",
    "background:#1b1b1f;border-top:1px solid #3a3a3f;",
    "padding:8px 8px calc(8px + env(safe-area-inset-bottom,0px));",
    "box-shadow:0 -4px 16px rgba(0,0,0,.4);text-align:center;line-height:normal;",
    "font-family:var(--ha-font-family-body,Roboto,system-ui,sans-serif);",
    "-webkit-tap-highlight-color:transparent;}",
    ":host(.open) .kb{transform:translateY(0);visibility:visible;pointer-events:auto;transition:transform .18s ease-out;}",
    // touch-action:none makes touch pointerdown events cancelable, so preventDefault() keeps
    // focus on the real input. Without it, kiosk Chromium delivers a non-cancelable
    // pointerdown, focus jumps to the key, the field blurs and keys stop registering.
    // It is not inherited, so it is set on every element.
    ".kb,.kb *{touch-action:none;}",
    ".kb-topbar{display:flex;justify-content:flex-end;padding:2px 4px 6px;}",
    ".kb-hide{color:#9aa0a6;font-family:inherit;font-size:22px;background:none;border:none;padding:4px 10px;}",
    ".kb-row{display:flex;gap:6px;margin-bottom:6px;justify-content:center;}",
    "button.kb-key{flex:1 1 0;min-width:0;font-size:var(--kb-font);",
    // Never so tall that the Hide button leaves the screen.
    "height:max(20px,min(var(--kb-height),calc((100vh - 140px) / var(--kb-rows) - 6px)));",
    "background:#3a3a3f;color:#f1f1f1;border:none;border-radius:8px;padding:0;",
    "font-family:inherit;-webkit-user-select:none;user-select:none;}",
    "button.kb-key:active{background:#54545b;}",
    "button.kb-key.wide{flex:1.6 1 0;font-size:calc(var(--kb-font) * .8);}",
    "button.kb-key.space{flex:6 1 0;}",
    "button.kb-key.accent{background:#565660;}"
  ].join("");

  const hasPopover = typeof HTMLElement.prototype.showPopover === "function";

  function createKeyboard() {
    host = document.createElement("div");
    host.id = KB_ID;
    if (hasPopover) host.setAttribute("popover", "manual");
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = STYLE;
    panel = document.createElement("div");
    panel.className = "kb";
    const topbar = document.createElement("div");
    topbar.className = "kb-topbar";
    const hideBtn = document.createElement("button");
    hideBtn.className = "kb-hide";
    hideBtn.tabIndex = -1;
    hideBtn.textContent = "⌄ Hide";
    topbar.appendChild(hideBtn);
    rowsContainer = document.createElement("div");
    panel.append(topbar, rowsContainer);
    root.append(style, panel);

    // Keys act on pointerdown, not click: preventDefault() on the down event keeps focus on
    // the field, and on touch screens that can suppress the click that would follow.
    panel.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (e.button > 0) return; // right and middle buttons do not type
      const btn = e.target.closest("button.kb-key");
      if (btn) {
        const rowEl = btn.parentNode;
        const rows = numericMode ? current.numericRows : current.rows;
        handleKey(rows[Array.prototype.indexOf.call(rowsContainer.children, rowEl)]
          [Array.prototype.indexOf.call(rowEl.children, btn)]);
        return;
      }
      if (e.target.closest(".kb-hide")) {
        const el = activeEl;
        close();
        if (el) el.blur();
      }
    });
    // Nothing done on the keyboard may look like a tap outside a dialog, picker or menu.
    ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "contextmenu", "touchstart", "touchend"]
      .forEach((type) => host.addEventListener(type, (e) => {
        e.stopPropagation();
        if (type === "mousedown" || type === "contextmenu") e.preventDefault();
      }));
  }

  function render() {
    host.style.setProperty("--kb-height", current.keyHeight + "px");
    host.style.setProperty("--kb-font", current.fontSize + "px");
    const rows = numericMode ? current.numericRows : current.rows;
    host.style.setProperty("--kb-rows", rows.length);
    if (builtRows === rows) {
      rows.forEach((row, r) => row.forEach((k, i) => {
        const label = keyLabel(k);
        const btn = rowsContainer.children[r].children[i];
        if (btn.textContent !== label) btn.textContent = label;
      }));
      return;
    }
    builtRows = rows;
    rowsContainer.textContent = "";
    rows.forEach((row) => {
      const rowEl = document.createElement("div");
      rowEl.className = "kb-row";
      row.forEach((k) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.tabIndex = -1;
        btn.className = "kb-key";
        if (k === "SPACE") btn.className += " space";
        else if (["⇧", "⌫", "⏎", "123", "ABC"].indexOf(k) !== -1) btn.className += " wide accent";
        btn.textContent = keyLabel(k);
        rowEl.appendChild(btn);
      });
      rowsContainer.appendChild(rowEl);
    });
  }

  function matches(el, selector) {
    try { return el.matches(selector); } catch (e) { return false; }
  }

  // Everything outside a modal dialog is inert, and popovers close on taps outside them,
  // so the keyboard has to sit inside whichever one holds the field. Walk up the rendered
  // tree: through slots and out of shadow roots.
  function layerOf(el) {
    for (let node = el; node; node = node.assignedSlot || node.parentNode || node.host) {
      if (node.nodeType === 1 && node !== document.body && (matches(node, "dialog:modal") || matches(node, ":popover-open"))) return node;
    }
    return document.body;
  }

  function onLayerClosed(e) {
    if (e.target !== layer || (e.type === "toggle" && e.newState !== "closed")) return;
    close(true);
  }

  function move(target) {
    if (layer) {
      layer.removeEventListener("close", onLayerClosed);
      layer.removeEventListener("toggle", onLayerClosed);
    }
    layer = target === document.body ? null : target;
    if (layer) {
      layer.addEventListener("close", onLayerClosed);
      layer.addEventListener("toggle", onLayerClosed);
    }
    if (host.parentNode !== target) target.appendChild(host); // moving a popover also closes it
  }

  function raise() {
    if (!hasPopover || matches(host, ":popover-open")) return;
    try { host.showPopover(); } catch (e) {
      // Refused while another popover is in the middle of opening or closing: try again after it.
      setTimeout(() => {
        if (!host.classList.contains("open") || matches(host, ":popover-open")) return;
        try { host.showPopover(); } catch (e2) { /* detached; the next tap tries again */ }
      });
    }
  }

  function lower() {
    if (lifted) { lifted.style.translate = ""; lifted = null; }
  }

  // Bring the field into view if the keyboard would cover it. A dialog that cannot scroll
  // far enough is moved up instead.
  function revealField(el) {
    const covered = () => el.getBoundingClientRect().bottom - (window.innerHeight - panel.offsetHeight);
    setTimeout(() => {
      if (el !== activeEl || covered() <= 0) return;
      el.scrollIntoView({ block: "center" });
      const dialog = layer && matches(layer, "dialog:modal") ? layer : null;
      if (!dialog || covered() <= 0) return;
      const up = Math.min(covered() + 8, Math.max(0, el.getBoundingClientRect().top - 8));
      lifted = dialog;
      dialog.style.translate = "0 " + -up + "px";
    }, layerOf(el) === document.body ? 50 : 300); // dialogs animate open
  }

  function cancelHide() {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
  }

  function onFieldChange() { if (activeEl) committed = activeEl.value; }

  // The fallback wrote the value, so the browser will not report the change itself.
  function leaveField() {
    if (!activeEl) return;
    if (editedByValue && activeEl.value !== committed) sendChange(activeEl);
    activeEl.removeEventListener("change", onFieldChange);
    activeEl.removeEventListener("blur", onBlur);
    editedByValue = false;
  }

  function selectField(el) {
    cancelHide();
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    if (el !== activeEl) {
      leaveField();
      lower();
      activeEl = el;
      committed = el.value;
      el.addEventListener("change", onFieldChange);
      el.addEventListener("blur", onBlur);
    }
    numericMode = el.type === "number" || el.type === "tel" || ["numeric", "decimal", "tel"].indexOf(el.inputMode) !== -1;
    shift = wantsCapital(el);
    if (!host) createKeyboard();
    move(layerOf(el));
    raise();
    render();
    void panel.offsetHeight; // so the slide-in runs
    host.classList.add("open");
    revealField(el);
  }

  function close(now) {
    cancelHide();
    leaveField();
    activeEl = null;
    lower();
    if (!host) return;
    host.classList.remove("open");
    const park = () => {
      closeTimer = null;
      if (hasPopover && matches(host, ":popover-open")) host.hidePopover();
      move(document.body);
    };
    if (closeTimer) clearTimeout(closeTimer);
    if (now) park(); else closeTimer = setTimeout(park, 200); // leave time to slide out
  }

  // focusin is composed, so composedPath()[0] is the real field even deep inside another
  // card's shadow root. But a move between two elements of the same shadow root never
  // leaves that root, so also listen there, and for blur on the field itself.
  function onFocusIn(e) {
    const el = e.composedPath()[0];
    if (!enabled || !el.getRootNode) return;
    const root = el.getRootNode();
    if (root !== document) root.addEventListener("focusin", onFocusIn);
    if (isTextInput(el)) selectField(el);
  }
  function onBlur() {
    if (!activeEl) return;
    if (editedByValue && activeEl.value !== committed) sendChange(activeEl);
    hideTimer = setTimeout(close, 150);
  }
  document.addEventListener("focusin", onFocusIn);
  // Some web-component fields send no focusin we catch on the first tap: after any tap that
  // leaves a text field focused, make sure the keyboard is up.
  document.addEventListener("pointerup", () => {
    if (!enabled) return;
    const el = deepActiveElement();
    if (!isTextInput(el)) return;
    // Only a different or closed field is new: re-doing it would cancel shift mid-word.
    if (el !== activeEl || !host.classList.contains("open") || (hasPopover && !matches(host, ":popover-open"))) selectField(el);
    else cancelHide();
  });

  // Take up new settings at once.
  function apply() {
    current = settings();
    enabled = detect().on;
    if (!enabled) close(true);
    else {
      // In the page from the start: a copy older than 1.1.0 loading later sees it and stays away.
      if (!host) { createKeyboard(); document.body.appendChild(host); }
      const el = deepActiveElement();
      if (activeEl && host) { shift = wantsCapital(activeEl); render(); }
      else if (isTextInput(el)) selectField(el);
    }
    window.dispatchEvent(new CustomEvent(CHANGED));
  }

  window.addEventListener("storage", (e) => { if (e.key === null || e.key.indexOf(KB_ID) === 0) apply(); });
  // In-app links such as a button leading to ?keyboard=on. Replacing redirects and the back
  // button are ignored, so an old address does not undo a later choice.
  window.addEventListener("location-changed", (e) => {
    if (!(e.detail && e.detail.replace) && applyAddress(location.href)) apply();
  });
  const pointer = window.matchMedia && window.matchMedia("(any-pointer: coarse)");
  if (pointer && pointer.addEventListener) pointer.addEventListener("change", apply);
  apply();

  // ---- Settings card -------------------------------------------------------------------

  const CARD_HTML = `
    <style>
      :host { display: block; }
      ha-card { display: block; padding: 16px; }
      h2 { margin: 0 0 12px; font-size: 1.3em; font-weight: 500; }
      .status { margin: 0 0 4px; font-weight: 500; }
      .detected { margin: 0 0 16px; color: var(--secondary-text-color, #666); font-size: .9em; }
      .modes { display: flex; gap: 8px; margin-bottom: 16px; }
      button { flex: 1; min-height: 48px; border-radius: 8px; border: 1px solid var(--divider-color, #ccc);
        background: transparent; color: var(--primary-text-color, #222); font: inherit; cursor: pointer; }
      button[aria-pressed="true"] { background: var(--primary-color, #03a9f4); color: var(--text-primary-color, #fff);
        border-color: transparent; }
      label { display: block; margin-bottom: 12px; }
      input[type="range"] { display: block; width: 100%; height: 40px; accent-color: var(--primary-color, #03a9f4); }
      .capitals { display: block; width: 100%; margin-bottom: 16px; }
      .try { box-sizing: border-box; width: 100%; min-height: 48px; padding: 8px 12px; font: inherit; border-radius: 8px;
        border: 1px solid var(--divider-color, #ccc); background: transparent; color: var(--primary-text-color, #222); }
    </style>
    <ha-card>
      <h2></h2>
      <p class="status" role="status"></p>
      <p class="detected"></p>
      <div class="modes" role="group" aria-label="Keyboard on this screen">
        <button type="button" data-mode="auto">Automatic</button>
        <button type="button" data-mode="on">Always on</button>
        <button type="button" data-mode="off">Off</button>
      </div>
      <label>Key height: <output data-for="keyHeight"></output><input type="range" name="keyHeight" min="36" max="140" step="2"></label>
      <label>Letter size: <output data-for="fontSize"></output><input type="range" name="fontSize" min="20" max="60" step="1"></label>
      <button type="button" class="capitals"></button>
      <input class="try" type="text" placeholder="Try the keyboard here" aria-label="Try the keyboard">
    </ha-card>`;

  function saveSetting(name, value, fallback) {
    const c = storedConfig();
    if (value === fallback) delete c[name];
    else c[name] = value;
    write(CONFIG_KEY, Object.keys(c).length ? JSON.stringify(c) : null);
    apply();
  }

  class OnscreenKeyboardCard extends HTMLElement {
    static getStubConfig() { return {}; }

    constructor() {
      super();
      this._config = {};
      this._update = () => this._render();
      const root = this.attachShadow({ mode: "open" });
      root.innerHTML = CARD_HTML;
      root.querySelectorAll("[data-mode]").forEach((button) => button.addEventListener("click", () => {
        forgetAddressParameter();
        write(KB_ID, button.dataset.mode === "auto" ? null : button.dataset.mode);
        apply();
      }));
      root.querySelectorAll("input[type=range]").forEach((range) => range.addEventListener("input", () =>
        saveSetting(range.name, Number(range.value), range.name === "keyHeight" ? 74 : 30)));
      root.querySelector(".capitals").addEventListener("click", () =>
        saveSetting("autoCapitalise", !current.autoCapitalise, true));
    }

    setConfig(config) {
      this._config = config || {};
      this._render();
    }

    set hass(hass) { /* settings belong to the browser, not to Home Assistant */ }
    getCardSize() { return 7; }
    getGridOptions() { return { columns: 12, min_columns: 6 }; }

    connectedCallback() {
      window.addEventListener(CHANGED, this._update);
      this._render();
    }
    disconnectedCallback() { window.removeEventListener(CHANGED, this._update); }

    _render() {
      const root = this.shadowRoot;
      const state = detect();
      root.querySelector("h2").textContent = this._config.title || "On-screen keyboard";
      root.querySelector(".status").textContent = (state.on ? "On" : "Off") + " on this screen: " + state.reason + ".";
      root.querySelector(".detected").textContent = "Detected: " + state.touchPoints + " touch points, " +
        (state.coarse ? "a" : "no") + " coarse pointer, " +
        (state.ownKeyboard ? "a device with its own keyboard" : "no built-in keyboard expected") + ". Version " + VERSION + ".";
      root.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode)));
      ["keyHeight", "fontSize"].forEach((name) => {
        root.querySelector("input[name=" + name + "]").value = current[name];
        root.querySelector("output[data-for=" + name + "]").textContent = current[name] + " px";
      });
      const capitals = root.querySelector(".capitals");
      capitals.textContent = "Capital first letter: " + (current.autoCapitalise ? "on" : "off");
      capitals.setAttribute("aria-pressed", String(current.autoCapitalise));
    }
  }

  if (window.customElements && !customElements.get(CARD)) {
    customElements.define(CARD, OnscreenKeyboardCard);
    window.customCards = window.customCards || [];
    window.customCards.push({
      type: CARD,
      name: "On-Screen Keyboard settings",
      description: "Turns the on-screen keyboard on or off for this screen and sets its size.",
      documentationURL: DOCS
    });
  }
  console.info("onscreen-keyboard-card " + VERSION);
})();
