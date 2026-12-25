// Draws every icon file of the app from the drawings in docs/brand. Run it after changing one:
//   npm --prefix ui ci && node scripts/icons.mjs
// Needs Playwright's Chromium (`npx playwright install chromium`) or CHROME_PATH.
// Small sizes have drawings of their own, because thin strokes blur away there.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { chromium } = createRequire(`${root}ui/`)("playwright");
const icons = `${root}app/icons/`;
const drawing = (size) => readFileSync(`${root}docs/brand/${size <= 24 ? "icon-16" : size <= 44 ? "icon-32" : "icon"}.svg`, "utf8");

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage();
const done = new Map();
async function png(size) {
  if (!done.has(size)) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${drawing(size)}`);
    done.set(size, await page.screenshot({ omitBackground: true }));
  }
  return done.get(size);
}

const files = { "32x32": 32, "64x64": 64, "128x128": 128, "128x128@2x": 256, icon: 512, StoreLogo: 50 };
for (const size of [30, 44, 71, 89, 107, 142, 150, 284, 310]) files[`Square${size}x${size}Logo`] = size;
for (const [name, size] of Object.entries(files)) writeFileSync(`${icons}${name}.png`, await png(size));
writeFileSync(`${root}docs/brand/logo-256.png`, await png(256));
writeFileSync(`${root}docs/brand/logo-1024.png`, await png(1024));

// Tauri takes the first picture for the window and the tray, so 32 comes before the smaller ones.
const layers = [32, 16, 20, 24, 40, 48, 64, 128, 256];
const head = Buffer.alloc(6 + 16 * layers.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(layers.length, 4);
let offset = head.length;
for (const [i, size] of layers.entries()) {
  const at = 6 + 16 * i;
  const { length } = await png(size);
  head[at] = head[at + 1] = size % 256; // 0 stands for 256
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += length;
}
writeFileSync(`${icons}icon.ico`, Buffer.concat([head, ...(await Promise.all(layers.map(png)))]));

const block = (type, data) => {
  const start = Buffer.alloc(8);
  start.write(type, "latin1");
  start.writeUInt32BE(data.length + 8, 4);
  return Buffer.concat([start, data]);
};
const mac = [];
for (const [type, size] of [["ic07", 128], ["ic08", 256], ["ic09", 512], ["ic10", 1024], ["ic11", 32], ["ic12", 64]]) mac.push(block(type, await png(size)));
writeFileSync(`${icons}icon.icns`, block("icns", Buffer.concat(mac)));
await browser.close();
