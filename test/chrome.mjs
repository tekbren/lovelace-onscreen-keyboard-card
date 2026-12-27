// Runs a page in headless Chrome or Edge (own throwaway profile) and returns the DOM, or writes a screenshot.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const CHROME = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((p) => p && existsSync(p));

export function chrome(url, { shot, width = 800, height = 600, agent = "Mozilla/5.0 (X11; Linux x86_64)" } = {}) {
  const profile = mkdtempSync(join(tmpdir(), "headless-"));
  const args = ["--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars", "--allow-file-access-from-files",
    `--user-data-dir=${profile}`, `--window-size=${width},${height}`, `--user-agent=${agent}`, "--virtual-time-budget=8000",
    shot ? `--screenshot=${shot}` : "--dump-dom", url];
  const r = spawnSync(CHROME, args, { encoding: "utf8", timeout: 40000, killSignal: "SIGKILL" });
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  return r.stdout || "";
}
