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

async function page({ set = "", hash = "home", width = 1440, height = 900 }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${BASE}?set=${set}#/${hash}`);
  // The app window has no "sample data" mark.
  await p.addStyleTag({ content: ".sample-tag{display:none}" });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(400);
  return p;
}

async function shot(p, name) {
  // What only the browser preview says (no microphone, no offline voice).
  await p.evaluate(() => {
    for (const el of document.querySelectorAll("p, .toast")) if (el.textContent.startsWith("Bản xem thử")) el.style.display = "none";
  });
  await p.mouse.move(0, 0);
  await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(out, name), type: "jpeg", quality: 88 });
  console.log("wrote", name);
  await p.context().close();
}

async function study(set, name) {
  const p = await page({ set, hash: "study/1" });
  await p.locator("button.sw", { hasText: "静" }).first().click();
  await p.getByRole("textbox", { name: /Nghĩa/ }).fill("yên tĩnh, tĩnh lặng");
  await p.evaluate(() => document.activeElement?.blur());
  await shot(p, name);
}

// The Study screen with the Lookup open on 静か, dark and light.
await study("", "hero.jpg");
await study("theme:light,theme_day:pastel", "study-light.jpg");

// The two Study modes where the learner speaks or types.
for (const [tab, name] of [["Shadowing", "shadowing.jpg"], ["Luyện nghe", "dictation.jpg"]]) {
  const p = await page({ hash: "study/1" });
  await p.getByRole("tab", { name: tab }).click();
  await shot(p, name);
}

await shot(await page({ hash: "home" }), "home.jpg");
await shot(await page({ hash: "words/2" }), "words.jpg");
await shot(await page({ hash: "settings/look" }), "themes.jpg");

const review = await page({ hash: "review" });
await review.getByRole("button", { name: /Hiện đáp án|Xem đáp án/ }).click();
await shot(review, "review.jpg");

await browser.close();
server.kill();
if (errors.length) console.error("page errors:\n" + errors.join("\n"));
process.exit(errors.length ? 1 : 0);
