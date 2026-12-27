// Run: node --test test/*.test.mjs   (needs Chrome or Chromium; set CHROME to its path if it is somewhere else)
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHROME, chrome } from "./chrome.mjs";

const page = new URL("page.html", import.meta.url).href;
const run = (hash = "") => JSON.parse(chrome(page + hash).match(/RESULT(\{.*?\})END/)[1]);

test("opens on text fields, types, deletes, switches to numbers and sends Enter", { skip: !CHROME }, () => {
  assert.deepEqual(run(), { dateOpens: false, opens: true, typed: "Hi ", numeric: "Hi 7", entered: true });
});
test("a browser's own settings change the layout, key height and capitals", { skip: !CHROME }, () => {
  assert.deepEqual(run("#custom"), { dateOpens: false, opens: true, typed: "åb", height: "50px" });
});
