// Drives headless Chrome or Chromium over its DevTools protocol (own throwaway profile), so tests
// use real mouse, touch and keyboard input. Serves the page and the card on a local port.
// Needs Node 22 or later; no packages.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const CHROME = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((p) => p && existsSync(p));

export const LINUX = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FILES = { "/page.html": ["page.html", "text/html"], "/onscreen-keyboard-card.js": ["../onscreen-keyboard-card.js", "text/javascript"] };

export async function launch() {
  const server = createServer((req, res) => {
    const file = FILES[new URL(req.url, "http://x").pathname];
    if (!file) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": file[1] + "; charset=utf-8" }).end(readFileSync(new URL(file[0], import.meta.url)));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const profile = mkdtempSync(join(tmpdir(), "headless-"));
  const child = spawn(CHROME, ["--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
  const exited = new Promise((r) => child.once("exit", r));
  const portFile = join(profile, "DevToolsActivePort");
  let port;
  for (let i = 0; i < 200 && !port; i++) {
    await sleep(100);
    if (existsSync(portFile)) port = readFileSync(portFile, "utf8").split("\n")[0];
  }
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const socket = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r, j) => { socket.onopen = r; socket.onerror = j; });

  let id = 0;
  const waiting = new Map();
  const errors = [];
  let loaded;
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); }
    else if (m.method === "Page.loadEventFired" && loaded) loaded();
    else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description);
  };
  const send = (method, params = {}) => new Promise((r, j) => { waiting.set(++id, [r, j]); socket.send(JSON.stringify({ id, method, params })); });
  await send("Page.enable");
  await send("Runtime.enable");
  // A kiosk's page has focus; without this, headless Chrome sends no focus events until a click.
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });

  const page = {
    origin, errors, send, sleep,
    async eval(expression) {
      const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      return r.result.value;
    },
    // A fresh visit: chosen device, and storage cleared and then filled.
    async open({ agent = LINUX, touch = 5, width = 900, height = 700, store = {}, query = "", keep = false } = {}) {
      await send("Emulation.setUserAgentOverride", { userAgent: agent });
      await send("Emulation.setTouchEmulationEnabled", { enabled: touch > 0, maxTouchPoints: Math.max(touch, 1) });
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
      if (!keep) {
        await page.load(origin + "/page.html?empty");
        await page.eval(`localStorage.clear(); Object.entries(${JSON.stringify(store)}).forEach(([k, v]) => localStorage.setItem(k, v))`);
      }
      await page.load(origin + "/page.html" + query);
    },
    async load(url) {
      const done = new Promise((r) => { loaded = r; });
      await send("Page.navigate", { url });
      await done;
      await sleep(50);
    },
    async click(x, y, button = "left") {
      for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button, clickCount: 1 });
      await sleep(30);
    },
    async touch(x, y) {
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await sleep(60);
    },
    // Centre of an element given as a page expression.
    async at(expression) {
      return page.eval(`(() => { const r = (${expression}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    },
    async tap(expression) { await page.click(...await page.at(expression)); },
    async keys(...labels) {
      for (const label of labels) await page.tap(`key(${JSON.stringify(label)})`);
    },
    async type(text) { await send("Input.insertText", { text }); },
    // Tap a field and wait for the keyboard to finish sliding in.
    async focus(expression) { await page.tap(expression); await sleep(450); },
    async shot(path) {
      const r = await send("Page.captureScreenshot", { format: "png" });
      writeFileSync(path, Buffer.from(r.data, "base64"));
    },
    async close() {
      send("Browser.close").catch(() => {});
      const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
      await exited;
      clearTimeout(timer);
      socket.close();
      server.close();
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  };
  return page;
}
