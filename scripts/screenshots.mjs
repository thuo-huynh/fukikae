// Regenerates the README images in docs/images from the UI build with its sample data
// (ui/src/mock.ts; the app window is the same UI).
//
//   npm --prefix ui run build && node scripts/screenshots.mjs
//
// Needs Playwright's Chromium (`npx playwright install chromium`) or CHROME_PATH.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(path.join(root, "ui/package.json"))("playwright");
const out = path.join(root, "docs/images");
const PORT = 4183;
const BASE = `http://localhost:${PORT}/`;
fs.mkdirSync(out, { recursive: true });
if (!fs.existsSync(path.join(root, "ui/dist/index.html"))) {
  console.error("ui/dist is missing: run `npm --prefix ui run build` first.");
  process.exit(1);
}

const vite = path.join(root, "ui/node_modules/vite/bin/vite.js");
const server = spawn(process.execPath, [vite, "preview", "--port", String(PORT), "--strictPort"], { cwd: path.join(root, "ui"), stdio: "ignore" });
process.on("exit", () => server.kill());
for (let i = 0; i < 50; i++) {
  try {
    if ((await fetch(BASE)).ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 200));
}

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const errors = [];

async function page({ dark = false, query = "", hash = "#/home", width = 1440, height = 900 }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${BASE}${query}${hash}`);
  await p.addStyleTag({ content: ".rail-sample{display:none !important}" });
  if (dark) await p.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(400);
  return p;
}

async function shot(p, name) {
  await p.screenshot({ path: path.join(out, name) });
  console.log("wrote", name);
  await p.context().close();
}

// Study: the hero, with the Lookup open on 静か.
let p = await page({ hash: "#/study/1" });
await p.locator(".jp-line .tok", { hasText: "静" }).first().click();
await p.locator(".popup").waitFor();
await p.fill("#pop-vi", "yên tĩnh, tĩnh lặng");
await p.waitForTimeout(300);
await shot(p, "hero.png");

p = await page({ hash: "#/study/1", dark: true });
await shot(p, "study-dark.png");

p = await page({ hash: "#/home" });
await shot(p, "home.png");

p = await page({ hash: "#/review" });
await p.getByRole("button", { name: /Hiện đáp án/ }).click();
await p.waitForTimeout(200);
await shot(p, "review.png");

p = await page({ hash: "#/home", query: "?empty" });
await shot(p, "welcome.png");

await browser.close();
server.kill();
if (errors.length) console.error("page errors:\n" + errors.join("\n"));
process.exit(errors.length ? 1 : 0);
