// Run: node --test test/*.test.mjs   (needs Chrome or Chromium; set CHROME to its path if it is somewhere else)
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHROME, launch } from "./chrome.mjs";

const AGENTS = {
  android: "Mozilla/5.0 (Linux; Android 13; Board) AppleWebKit/537.36 Chrome/140.0 Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36",
  chromeos: "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/140.0 Safari/537.36"
};

// Without Chrome the browser tests are skipped on a developer's machine, but must not pass unseen in CI.
describe("keyboard", { skip: !CHROME && !process.env.CI }, () => {
  let page;
  before(async () => {
    assert.ok(CHROME, "Chrome or Chromium is required when CI is set");
    page = await launch();
  });
  after(async () => { await page?.close(); });

  const value = () => page.eval(`document.querySelector("#stage input, #stage textarea").value`);
  const count = (type) => page.eval(`log.filter((t) => t === "${type}").length`);
  async function start(html, options) {
    await page.open(options);
    await page.eval(`field(${JSON.stringify(html)})`);
    await page.focus(`document.querySelector("#stage input, #stage textarea")`);
  }
  const leave = async () => { await page.click(880, 20); await page.sleep(250); };

  test("types, deletes, switches to numbers, ignores date fields and other buttons", async () => {
    await start('<input id="f">');
    assert.equal(await page.eval("isOpen()"), true);
    await page.keys("H", "i", "", "y", "⌫", "123", "7");
    assert.equal(await value(), "Hi 7");
    await page.click(...await page.at(`key("8")`), "right");
    assert.equal(await value(), "Hi 7");
    await leave();
    assert.equal(await page.eval("isOpen()"), false);
    await page.eval(`field('<input type="date">')`);
    await page.focus(`document.querySelector("#stage input")`);
    assert.equal(await page.eval("isOpen()"), false);
    assert.deepEqual(page.errors, []);
  });

  test("real touch taps type and keep the field focused", async () => {
    await start('<input id="f">');
    for (const k of ["O", "k"]) await page.touch(...await page.at(`key("${k}")`));
    assert.equal(await value(), "Ok");
    assert.equal(await page.eval("document.activeElement.id"), "f");
  });

  test("sends change when the field is left, once", async () => {
    await start('<input id="f" value="a">');
    await page.keys("b");
    await leave();
    assert.equal(await count("change"), 1);
  });

  test("keeps unfinished numbers: decimals and negatives", async () => {
    await start('<input id="f" type="number">');
    await page.keys("1", ".", "5");
    assert.equal(await value(), "1.5");
    await leave();
    assert.equal(await count("change"), 1);
    await start('<input id="f" type="number">');
    await page.keys("-", "5", "⏎");
    assert.equal(await value(), "-5");
    assert.equal(await count("change"), 1);
    await leave();
    assert.equal(await count("change"), 1);
    await start('<input id="f" type="number" value="7">');
    await page.keys("ABC", "a");
    assert.equal(await value(), "7", "letters are refused without emptying the field");
  });

  test("obeys maxlength and deletes a whole emoji", async () => {
    await start('<input id="f" maxlength="3">', { store: { "lovelace-osk-config": JSON.stringify({ rows: [["a", "😀", "⌫"]] }) } });
    await page.keys("A", "a", "a", "a", "a");
    assert.equal(await value(), "Aaa");
    await page.keys("⌫", "⌫", "⌫", "😀", "⌫");
    assert.equal(await value(), "");
  });

  test("without execCommand: same results, and change is still sent", async () => {
    await start('<input id="f" maxlength="3">', { store: { "lovelace-osk-config": JSON.stringify({ rows: [["a", "😀", "⌫", "⏎"]] }) } });
    await page.eval("document.execCommand = () => false");
    await page.keys("A", "😀", "⌫", "a", "a", "a");
    assert.equal(await value(), "Aaa");
    await leave();
    assert.equal(await count("change"), 1);
  });

  test("Enter: new line in a text area; change then submit in a form", async () => {
    await start('<textarea id="f"></textarea>');
    await page.keys("A", "⏎", "b");
    assert.equal(await value(), "A\nb");
    await start('<form><input id="f"></form>');
    await page.eval(`document.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); log.push("submit"); })`);
    await page.keys("A", "⏎");
    assert.deepEqual(await page.eval(`log.filter((t) => t !== "input" && t !== "click")`), ["keydown", "change", "submit", "keyup"]);
    await leave();
    assert.equal(await count("change"), 1);
    await start('<form><input id="f"><button>Go</button></form>');
    await page.eval(`document.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); log.push("submit"); });
      document.querySelector("#f").addEventListener("keydown", (e) => e.preventDefault())`);
    await page.keys("A", "⏎");
    assert.equal(await count("submit"), 0, "a page that handles Enter itself is left to it");
  });

  test("no automatic capital where case matters", async () => {
    for (const attributes of ['type="password"', 'type="email"', 'type="url"', 'type="tel"', 'autocapitalize="none"',
      'autocapitalize="off"', 'inputmode="email"', 'autocomplete="username"']) {
      await start(`<input id="f" ${attributes}>`);
      if (attributes === 'type="tel"') await page.keys("ABC");
      await page.keys("a", "b");
      assert.equal(await value(), "ab", attributes);
    }
    await start('<input id="f">');
    await page.keys("A", "b");
    assert.equal(await value(), "Ab");
  });

  test("automatic mode: needs touch, stays off where there is a keyboard, can be forced", async () => {
    const on = async (options) => { await start('<input id="f">', options); return page.eval("isOpen()"); };
    assert.equal(await on({ touch: 5 }), true, "Linux with touch");
    assert.equal(await on({ touch: 0 }), false, "Linux without touch");
    assert.equal(await on({ touch: 0, agent: AGENTS.chromeos }), false);
    assert.equal(await on({ touch: 5, agent: AGENTS.windows }), true);
    assert.equal(await on({ touch: 0, agent: AGENTS.windows }), false);
    for (const agent of ["android", "iphone", "ipad"]) assert.equal(await on({ agent: AGENTS[agent] }), false, agent);
    assert.equal(await page.eval("kb()"), null, "nothing is added to the page when off");
    assert.equal(await on({ agent: AGENTS.android, store: { "lovelace-osk": "on" } }), true);
    assert.equal(await on({ store: { "lovelace-osk": "off" } }), false);
  });

  test("?keyboard= is remembered, also after in-app navigation and reload", async () => {
    await page.open({ touch: 0, query: "?keyboard=on" });
    assert.equal(await page.eval(`localStorage.getItem("lovelace-osk")`), "on");
    await page.open({ touch: 0, query: "", keep: true });
    await page.eval(`field('<input id="f">')`);
    await page.focus(`document.getElementById("f")`);
    assert.equal(await page.eval("isOpen()"), true);
    await page.open({ keep: true, query: "?keyboard=off" });
    assert.equal(await page.eval(`localStorage.getItem("lovelace-osk")`), "off");
    await page.open({ keep: true, query: "?keyboard=auto&auth_callback=1" });
    assert.equal(await page.eval(`localStorage.getItem("lovelace-osk")`), null);
    await page.eval(`history.pushState(null, "", "/lovelace/0?keyboard=on"); dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }))`);
    assert.equal(await page.eval(`localStorage.getItem("lovelace-osk")`), "on");
  });

  test("?keyboard= is read when the script loads after the app has moved on", async () => {
    await page.open({ touch: 0 });
    await page.load(page.origin + "/page.html?empty");
    await page.eval("localStorage.clear()");
    // Same document: the address changes before the resource is (re)run.
    await page.load(page.origin + "/page.html?keyboard=on");
    await page.eval(`localStorage.clear(); history.replaceState(null, "", "/lovelace/0"); window.__lovelaceOsk = undefined;
      document.getElementById("lovelace-osk")?.remove();
      import("/onscreen-keyboard-card.js?again")`);
    assert.equal(await page.eval(`localStorage.getItem("lovelace-osk")`), "on");
  });

  // Dialogs: a modal dialog in a shadow root, with the field slotted into it from outside,
  // and transformed and clipped like a real one.
  const DIALOG = (kind) => `(() => {
    const stage = document.getElementById("stage");
    stage.innerHTML = "<div id='host'></div>";
    const host = stage.firstChild;
    host.attachShadow({ mode: "open" }).innerHTML = "<div id='inner'></div>";
    const wrap = host.shadowRoot.firstChild;
    wrap.attachShadow({ mode: "open" }).innerHTML = "<style>div{display:flex;width:200px}dialog{transform:translateZ(0);overflow:hidden;width:500px;height:300px;padding:20px}</style>" +
      "<${kind}><slot></slot></${kind.split(" ")[0]}>";
    wrap.innerHTML = "<input id='f' style='margin-top:200px'>";
    window.box = wrap.shadowRoot.querySelector("${kind.split(" ")[0]}");
    window.input = wrap.querySelector("input");
    watch(input);
    window.outside = 0;
    for (const t of ["click", "pointerdown", "mousedown", "touchstart"]) document.addEventListener(t, (e) => { if (e.composedPath()[0].closest?.("button")) outside++; });
  })()`;

  for (const touch of [false, true]) {
    test(`works inside a modal dialog in a shadow root (${touch ? "touch" : "mouse"})`, async () => {
      await page.open();
      await page.eval(DIALOG("dialog"));
      await page.eval("box.showModal()");
      await page.focus("input");
      assert.equal(await page.eval("kb().getRootNode() === box.getRootNode() && kb().parentNode === box"), true);
      for (const k of ["O", "k"]) await (touch ? page.touch : page.click)(...await page.at(`key("${k}")`));
      assert.equal(await page.eval("input.value"), "Ok");
      assert.equal(await page.eval("input.getRootNode().activeElement === input && box.open"), true);
      assert.equal(await page.eval(`(() => { const r = kb().getBoundingClientRect(); return r.bottom === innerHeight && r.width === innerWidth; })()`), true, "full width at the bottom of the screen");
      assert.equal(await page.eval("kb().shadowRoot.querySelector('.kb').getBoundingClientRect().width === innerWidth"), true, "styles around it cannot squash it");
      assert.equal(await page.eval("input.getBoundingClientRect().bottom <= kb().getBoundingClientRect().top"), true, "the field is not covered");
      assert.equal(await page.eval("outside"), 0, "key taps do not reach the document");
      await page.eval("box.close()");
      await page.sleep(300);
      assert.equal(await page.eval("isOpen() || kb().parentNode !== document.body || box.style.translate !== ''"), false);
      // And again after the dialog has been removed altogether.
      await page.eval("box.showModal()");
      await page.focus("input");
      await page.eval("document.getElementById('stage').innerHTML = ''");
      await page.sleep(300);
      await page.eval(`field('<input id="g">')`);
      await page.focus(`document.getElementById("g")`);
      await page.keys("A");
      assert.equal(await value(), "A");
      assert.deepEqual(page.errors, []);
    });
  }

  test("works inside a popover, which key taps leave open", async () => {
    await page.open();
    await page.eval(DIALOG("div popover"));
    await page.eval("box.showPopover()");
    await page.focus("input");
    await page.keys("O", "k");
    assert.equal(await page.eval("input.value"), "Ok");
    assert.equal(await page.eval("box.matches(':popover-open') && outside === 0"), true);
    await page.eval("box.hidePopover()");
    await page.sleep(300);
    assert.equal(await page.eval("isOpen() || kb().parentNode !== document.body"), false);
  });

  test("a tall keyboard never covers the Hide button", async () => {
    const tall = { "lovelace-osk-config": JSON.stringify({ keyHeight: 140 }) };
    for (const [width, height, store] of [[800, 480, tall], [1024, 600, tall], [480, 320, {}]]) {
      await start('<input id="f">', { width, height, store });
      assert.equal(await page.eval(`kb().shadowRoot.querySelector(".kb").getBoundingClientRect().top >= 0`), true, `${width}x${height}`);
      await page.keys("A");
      assert.equal(await value(), "A");
      await page.tap(`kb().shadowRoot.querySelector(".kb-hide")`);
      await page.sleep(300);
      assert.equal(await page.eval("isOpen()"), false, `${width}x${height}`);
    }
  });

  test("is visible in popovers that focus a field while opening or closing", async () => {
    const shown = () => page.eval(`isOpen() && kb().matches(":popover-open") && kb().getBoundingClientRect().height > 100`);
    for (const kind of ["auto", "manual"]) {
      await page.open();
      await page.eval(`document.getElementById("stage").innerHTML = "<div id='pop' popover='${kind}'><input id='f' autofocus></div>"; pop.showPopover()`);
      await page.sleep(450);
      assert.equal(await shown(), true, kind);
      await page.keys("A");
      assert.equal(await page.eval("f.value"), "A", kind);
    }
    // Closing an auto popover hands focus back to the field it was opened from.
    await page.open();
    await page.eval(`document.getElementById("stage").innerHTML = "<input id='f'><div id='pop' popover><button id='b' autofocus>x</button></div>"; 0`);
    await page.focus("f");
    await page.eval("pop.showPopover()");
    await page.sleep(450);
    await page.eval("pop.hidePopover()");
    await page.sleep(450);
    assert.equal(await page.eval("document.activeElement === f"), true);
    assert.equal(await shown(), true, "after closing");
  });

  test("Enter saves once in a field that leaves itself on change, like Home Assistant's text row", async () => {
    for (const fallback of [false, true]) {
      await start('<input id="f">');
      if (fallback) await page.eval("document.execCommand = () => false");
      await page.eval(`window.saves = []; const el = document.getElementById("f");
        el.addEventListener("change", () => { saves.push(el.value); el.blur(); })`);
      await page.keys("A", "b", "⏎");
      await page.sleep(300);
      assert.deepEqual(await page.eval("saves"), ["Ab"], fallback ? "without execCommand" : "typed");
    }
  });

  test("does not add a second keyboard beside an older copy, whichever loads first", async () => {
    await page.open();
    // 0.3.0 gives up if an element with this id exists, so it must be there before any tap.
    assert.equal(await page.eval(`!!document.getElementById("lovelace-osk")`), true);
    await page.load(page.origin + "/page.html?empty");
    await page.eval(`document.getElementById("lovelace-osk")?.remove();
      document.body.insertAdjacentHTML("beforeend", "<div id='lovelace-osk'></div>");
      window.__lovelaceOsk = undefined; window.customCards = [];
      import("/onscreen-keyboard-card.js?again").then(() => 0)`);
    assert.equal(await page.eval("customCards.length"), 0);
  });

  test("follows focus between elements of one shadow root", async () => {
    await page.open();
    await page.eval(`document.getElementById("stage").innerHTML = "<div></div>";
      const root = document.querySelector("#stage div").attachShadow({ mode: "open" });
      root.innerHTML = "<button>x</button><input id='a'><input id='b' type='number'>";
      window.part = (s) => root.querySelector(s)`);
    await page.tap(`part("button")`);
    await page.eval(`part("#a").focus()`); // no tap, so only the focus events can tell
    await page.sleep(300);
    assert.equal(await page.eval("isOpen()"), true);
    await page.eval(`part("#b").focus()`);
    await page.sleep(300);
    await page.keys("4");
    assert.deepEqual(await page.eval(`[part("#a").value, part("#b").value]`), ["", "4"]);
    await page.eval(`part("button").focus()`);
    await page.sleep(300);
    assert.equal(await page.eval("isOpen()"), false);
  });

  test("keys cannot be reached with Tab, and Hide closes", async () => {
    await start('<input id="f">');
    assert.equal(await page.eval(`[...kb().shadowRoot.querySelectorAll("button")].every((b) => b.tabIndex === -1)`), true);
    await page.tap(`kb().shadowRoot.querySelector(".kb-hide")`);
    await page.sleep(300);
    assert.equal(await page.eval("isOpen() || document.activeElement.id === 'f'"), false);
    assert.equal(await page.eval(`getComputedStyle(kb().shadowRoot.querySelector(".kb")).visibility`), "hidden");
  });

  test("the settings card changes this screen at once", async () => {
    await page.open({ touch: 0, height: 1200, query: "?keyboard=auto" });
    const card = `document.querySelector("onscreen-keyboard-card")`;
    const part = (s) => `${card}.shadowRoot.querySelector(${JSON.stringify(s)})`;
    await page.eval(`const c = document.createElement("onscreen-keyboard-card"); c.setConfig({ type: "custom:onscreen-keyboard-card" });
      document.getElementById("stage").append(c); history.replaceState(null, "", "/page.html?keyboard=off&x=1")`);
    assert.equal(await page.eval(`customCards.filter((c) => c.type === "onscreen-keyboard-card").length`), 1);
    const status = () => page.eval(`${part(".status")}.textContent`);
    assert.match(await status(), /^Off on this screen: no touch screen found/);
    await page.tap(part('[data-mode="on"]'));
    assert.match(await status(), /^On on this screen: turned on/);
    assert.equal(await page.eval("location.search"), "?x=1", "the address no longer overrides the choice");
    await page.focus(part(".try"));
    assert.equal(await page.eval("isOpen()"), true);
    await page.eval(`const r = ${part('input[name="keyHeight"]')}; r.value = 50; r.dispatchEvent(new Event("input"));
      const s = ${part('input[name="fontSize"]')}; s.value = 24; s.dispatchEvent(new Event("input"))`);
    assert.equal(await page.eval(`getComputedStyle(key("a") || key("A")).height`), "50px");
    assert.equal(await page.eval(`getComputedStyle(key("a") || key("A")).fontSize`), "24px");
    await page.tap(part(".capitals"));
    await page.focus(part(".try"));
    await page.keys("a");
    assert.equal(await page.eval(`${part(".try")}.value`), "a");
    assert.deepEqual(await page.eval(`JSON.parse(localStorage.getItem("lovelace-osk-config"))`), { keyHeight: 50, fontSize: 24, autoCapitalise: false });
    await page.tap(part('[data-mode="off"]'));
    assert.equal(await page.eval("isOpen()"), false);
    await page.tap(part('[data-mode="auto"]'));
    assert.equal(await page.eval(`localStorage.getItem("lovelace-osk")`), null);
    assert.deepEqual(page.errors, []);
  });

  test("own rows are used; bad settings fall back", async () => {
    await start('<input id="f">', { store: { "lovelace-osk-config": JSON.stringify({ rows: [["å", "b"]], keyHeight: 5000 }) } });
    await page.keys("Å", "b");
    assert.equal(await value(), "Åb");
    assert.equal(await page.eval(`getComputedStyle(key("b")).height`), "74px");
    await start('<input id="f">', { store: { "lovelace-osk-config": "{nonsense" } });
    await page.keys("Q");
    assert.equal(await value(), "Q");
  });
});

test("the changelog names the version in the code", () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const version = read("../onscreen-keyboard-card.js").match(/const VERSION = "(.*)";/)[1];
  assert.ok(read("../CHANGELOG.md").includes("## " + version));
});
