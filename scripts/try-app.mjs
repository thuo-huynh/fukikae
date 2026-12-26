// Uses the installed app on Windows the way a learner does and looks at what Windows makes of it: the
// small window, the open dropdown, a word's meanings, the tray, starting with Windows, the reminder and the colours left
// for the installer. For GitHub, or a Windows account without Torii: it writes to its data.
//   node scripts/try-app.mjs <folder of fukikae.exe>
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const exe = join(resolve(process.argv[2]), "fukikae.exe");
const data = join(process.env.APPDATA, "app.fukikae.desktop");
const PORT = 9333;
mkdirSync("app-pictures", { recursive: true });

let failed = 0;
const check = (what, holds, seen) => {
  if (!holds) failed++;
  const line = `${holds ? "ok" : "WRONG"}: ${what}${seen === undefined ? "" : ` (${JSON.stringify(seen)})`}`;
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${line}\n`);
};
const powershell = (script) => execFileSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" }).trim();
const screen = (scale) => console.log(powershell(`.\\scripts\\windows-screen.ps1 -Width 1920 -Height 1080 -Scale ${scale}`));
async function until(what, f, seconds = 20) {
  for (let i = 0; i < seconds * 4; i++) {
    const found = await f();
    if (found) return found;
    await wait(250);
  }
  throw new Error(`waited ${seconds} s for ${what}`);
}

/** The running app, driven through the debugging port of its webview. */
class App {
  static async start(...args) {
    const app = new App();
    app.process = spawn(exe, args, { stdio: "ignore" });
    let seen;
    const page = await until("the page of the app", async () => {
      const pages = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json(), (e) => ((seen = String(e.cause ?? e)), []));
      if (pages.length) seen = pages.map((p) => `${p.type} ${p.url}`);
      return pages.find((p) => p.type === "page" && p.url.includes("tauri.localhost"));
    }, 60).catch((e) => {
      console.log("seen:", seen, "running:", app.running);
      console.log(powershell(`Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe' OR Name='fukikae.exe'" | ForEach-Object { $_.CommandLine }; Get-Content '${data}\\logs\\*' -Tail 30`));
      throw e;
    });
    app.socket = new WebSocket(page.webSocketDebuggerUrl);
    app.waiting = new Map();
    app.socket.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      app.waiting.get(m.id)?.(m);
      app.waiting.delete(m.id);
    };
    await new Promise((ok, no) => ((app.socket.onopen = ok), (app.socket.onerror = no)));
    await until("the app to draw", () => app.js(`!!document.querySelector("main")`));
    return app;
  }
  send(method, params = {}) {
    const id = (this.last = (this.last ?? 0) + 1);
    return new Promise((ok, no) => {
      this.waiting.set(id, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)));
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async js(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(`${expression}: ${r.exceptionDetails.exception?.description ?? JSON.stringify(r.exceptionDetails.exception?.value)}`);
    return r.result.value;
  }
  call(command, args = {}) {
    return this.js(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)}, ${JSON.stringify(args)})`);
  }
  window(what) {
    return this.call(`plugin:window|${what}`, { label: "main" });
  }
  async place() {
    return { ...(await this.window("outer_position")), ...(await this.window("inner_size")) };
  }
  click(selector) {
    return this.js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) throw new Error("nothing at " + ${JSON.stringify(selector)}); e.click(); })()`);
  }
  async key(key, code, vk, modifiers = 0) {
    const text = modifiers ? {} : key === "Enter" ? { text: "\r" } : key.length === 1 ? { text: key } : {};
    await this.send("Input.dispatchKeyEvent", { type: Object.keys(text).length ? "keyDown" : "rawKeyDown", key, code, windowsVirtualKeyCode: vk, modifiers, ...text });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk, modifiers });
    await wait(400);
  }
  ctrlM() {
    return this.key("m", "KeyM", 77, 2);
  }
  async go(hash) {
    await this.js(`void (location.hash = ${JSON.stringify(hash)})`);
    await wait(700);
  }
  async picture(name) {
    const { data } = await this.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(`app-pictures/${name}.png`, Buffer.from(data, "base64"));
  }
  get running() {
    return this.process.exitCode === null && this.process.signalCode === null;
  }
  async kill() {
    this.socket.close();
    this.process.kill();
    await until("the app to end", () => !this.running);
    await wait(2000);
  }
}

/** Buttons and Lines that reach out of the window. */
const OUTSIDE = `[...document.querySelectorAll("button, video, .timeline, .ja")].filter((e) => e.checkVisibility()).map((e) => [e.getAttribute("aria-label") ?? e.className, e.getBoundingClientRect()])
  .filter(([, r]) => r.width && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)).map(([name]) => name)`;
const near = (a, b, by = 2) => Math.abs(a - b) <= by;

screen(100);
// The variable for this in the environment is ignored for an administrator, which GitHub's account is.
powershell(`$at = 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments'; New-Item -Force $at | Out-Null; Set-ItemProperty $at 'fukikae.exe' '--remote-debugging-port=${PORT} --remote-allow-origins=*'`);
let app = await App.start();
const settings = Object.fromEntries(await app.call("settings"));
check("tray, start with Windows and reminder are off at first", ["tray", "autostart", "reminder"].every((k) => settings[k] === "off"));

await until("ffmpeg and the dictionaries", async () => (await app.call("models")).filter((m) => ["ffmpeg", "words", "dictionary"].includes(m.id) && m.state === "ready").length === 3, 600);
await app.call("model_auto_pause");
const ffmpeg = join(data, "models", "ffmpeg");
const bin = readdirSync(ffmpeg, { recursive: true }).find((f) => f.endsWith("ffmpeg.exe"));
const video = resolve("app-pictures", "thu.mp4");
execFileSync(join(ffmpeg, bin), ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=25:duration=300", "-f", "lavfi", "-i", "sine=duration=300", "-c:v", "libopenh264", "-b:v", "1M", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", video]);
const times = [...Array(60)].map((_, i) => `${i + 1}\n00:${String(Math.floor((i * 5) / 60)).padStart(2, "0")}:${String((i * 5) % 60).padStart(2, "0")},000 --> 00:${String(Math.floor((i * 5 + 4) / 60)).padStart(2, "0")}:${String((i * 5 + 4) % 60).padStart(2, "0")},500\n`);
writeFileSync("app-pictures/thu.ja.srt", times.map((t) => `${t}今日は新しいお寺へ行きました。\n`).join("\n"));
writeFileSync("app-pictures/thu.vi.srt", times.map((t) => `${t}Hôm nay tôi đã đến một ngôi chùa mới.\n`).join("\n"));
const source = await app.call("import_files", { paths: [video, resolve("app-pictures/thu.ja.srt"), resolve("app-pictures/thu.vi.srt")] });

// ---------- the small window (#17) ----------

await app.go("#/home");
const before = await app.place();
await app.ctrlM();
check("Ctrl+M does nothing outside a lesson", JSON.stringify(await app.place()) === JSON.stringify(before));

/** By the names the button that changes the style has for them. */
const SIZES = { "Dải ngang": ["strip", 760, 160], Vuông: ["square", 400, 502], "Rộng có phụ đề": ["wide", 800, 362] };
const shown = async () => (await app.js(`document.querySelector('button[title="Đổi kiểu cửa sổ nhỏ"]').getAttribute("aria-label")`)).replace("Đổi kiểu, đang là ", "");
for (const scale of [100, 125, 150]) {
  screen(scale);
  await wait(1500);
  await app.go("#/home");
  await app.go(`#/study/${source}`);
  await until("the video", () => app.js(`document.querySelector("video")?.readyState >= 2`));
  await app.js(`void ((window.same = document.querySelector("video")), (window.same.muted = true))`);
  await app.click(`.play[aria-label="Phát"]`);
  await wait(1000);
  const full = await app.place();
  const tried = new Set();
  for (let i = 0; i < 3; i++) {
    if (i === 0) await app.ctrlM();
    else await app.click(`button[title="Đổi kiểu cửa sổ nhỏ"]`);
    await wait(1000);
    const now = await app.place();
    const [style, ...size] = SIZES[await shown()];
    tried.add(style);
    const [w, h] = size.map((v) => (v * scale) / 100);
    const name = `small window ${style} at ${scale}%`;
    check(`${name} has its size`, near(now.width, w) && near(now.height, h), now);
    check(`${name} is on the screen`, now.x >= 0 && now.y >= 0 && now.x + now.width <= 1920 && now.y + now.height <= 1080);
    check(`${name} shows everything`, (await app.js(OUTSIDE)).length === 0, await app.js(OUTSIDE));
    check(`${name} is on top as the setting says`, (await app.window("is_always_on_top")) === (settings.mini_on_top === "on"));
    const at = await app.js(`window.same.currentTime`);
    await wait(1500);
    check(`${name} plays the same video on`, await app.js(`window.same === document.querySelector("video") && !window.same.paused && window.same.currentTime > ${at}`));
    await app.picture(`mini-${style}-${scale}`);
  }
  check("all three styles were tried", tried.size === 3);
  await app.click(`button[aria-label="Câu sau"]`);
  await app.click(`button[aria-label="Câu trước"]`);
  await app.click(`.play`);
  check("pauses from the small window", await app.js(`window.same.paused`));
  await app.ctrlM();
  await wait(1000);
  check(`back in its size and place at ${scale}%`, JSON.stringify(await app.place()) === JSON.stringify(full), [full, await app.place()]);
  check("and no longer on top", !(await app.window("is_always_on_top")));
}
screen(100);
await wait(1500);
await app.ctrlM();
await wait(800);
const [last] = SIZES[await shown()];
check("the last style is remembered", Object.fromEntries(await app.call("settings")).mini_style === last, last);
await app.kill();
app = await App.start();
const reopened = await app.place();
check("closed while small, it opens at its usual size", near(reopened.width, 1360) && near(reopened.height, 860), reopened);

// ---------- the open dropdown (#28) and the installer's colours (#42) ----------

const LUMINANCE = `const lum = (c) => { const [r, g, b] = c.match(/[\\d.]+/g).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };`;
await app.go("#/settings/look");
check("this WebView2 draws the list in the theme", await app.js(`CSS.supports("appearance", "base-select")`));
const themes = await app.js(`document.querySelectorAll(".theme").length`);
check("13 themes", themes === 13, themes);
const ini = () => (existsSync(join(data, "installer-theme.ini")) ? readFileSync(join(data, "installer-theme.ini"), "utf8") : "");
for (let i = 0; i < themes; i++) {
  await app.js(`document.querySelectorAll(".theme")[${i}].click()`);
  await wait(600);
  await app.js(`(() => { const s = document.querySelector('select[aria-label="Font giao diện"]'); s.scrollIntoView({ block: "center" }); s.focus(); s.showPicker(); })()`);
  await wait(400);
  const seen = await app.js(`(() => { ${LUMINANCE}
    const s = document.querySelector('select[aria-label="Font giao diện"]'), list = getComputedStyle(s, "::picker(select)"), probe = document.createElement("i");
    probe.style.color = "var(--surface)"; document.body.append(probe); const surface = getComputedStyle(probe).color; probe.remove();
    const options = [...s.options].map((o) => o.getBoundingClientRect());
    return { name: document.querySelectorAll(".theme")[${i}].getAttribute("aria-label"), open: s.matches(":open"), surface: list.backgroundColor === surface, contrast: contrast(getComputedStyle(s.options[0]).color, list.backgroundColor),
      inside: options.every((r) => r.top >= 0 && r.bottom <= innerHeight && r.height > 0), bold: getComputedStyle(s.selectedOptions[0]).fontWeight, bg: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || document.documentElement.style.background, mode: ${"`"}\${document.querySelectorAll(".theme")[${i}].getAttribute("aria-label").endsWith("tối") ? "dark" : "light"}${"`"} };
  })()`);
  check(`dropdown in ${seen.name}`, seen.open && seen.surface && seen.contrast >= 4.5 && seen.inside && seen.bold === "700", seen);
  if (i === 0 || i === themes - 1) await app.picture(`dropdown-${i}`);
  await app.key("Escape", "Escape", 27);
  const left = ini();
  check(`the installer gets ${seen.name}`, left.includes(`mode=${seen.mode}`) && left.toLowerCase().split(`[${seen.mode}]`)[1]?.includes(`background=${seen.bg.toLowerCase()}`), seen.bg);
}
const font = `document.querySelector('select[aria-label="Font giao diện"]')`;
const value = await app.js(`${font}.value`);
const open = () => app.js(`(() => { ${font}.focus(); ${font}.showPicker(); })()`);
await open();
await app.key("End", "End", 35);
await app.key("Escape", "Escape", 27);
check("Esc closes the list and changes nothing", await app.js(`${font}.value === ${JSON.stringify(value)} && !${font}.matches(":open") && document.activeElement === ${font}`));
await open();
await app.key("End", "End", 35);
await app.key("Enter", "Enter", 13);
check("End and Enter pick the last one", await app.js(`${font}.selectedIndex === ${font}.options.length - 1 && !${font}.matches(":open")`));
await open();
await app.key("Home", "Home", 36);
await app.key("Enter", "Enter", 13);
check("Home and Enter pick the first one", await app.js(`${font}.selectedIndex === 0`));
await app.call("set_setting", { key: "accent_color", value: "#6CC8FF" });
await app.js(`[...document.querySelectorAll('[aria-label="Màu nhấn"] *')].find((e) => e.textContent.trim() === "Tự chọn").click()`);
await wait(700);
check("the installer gets the learner's own accent", ini().includes("accent="), ini().match(/accent=\S+/g));
await app.go(`#/study/${source}`);
await until("the speed", () => app.js(`!!document.querySelector('select[aria-label="Tốc độ"]')`));
await app.js(`(() => { const s = document.querySelector('select[aria-label="Tốc độ"]'); s.focus(); s.showPicker(); })()`);
await wait(500);
check("the speed list opens inside the window", await app.js(`[...document.querySelector('select[aria-label="Tốc độ"]').options].every((o) => { const r = o.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; })`));
await app.picture("dropdown-speed");
await app.key("Escape", "Escape", 27);

// ---------- what a word means (ADR 0017) ----------

await app.js(`(() => {
  const written = (e) => { const c = e.cloneNode(true); c.querySelectorAll("rt, rp, small").forEach((r) => r.remove()); return c.textContent; };
  const word = [...document.querySelectorAll("main button")].find((b) => written(b) === "新しい");
  if (!word) throw new Error("no 新しい to press");
  word.click();
})()`);
await until("the Lookup", () => app.js(`!!document.querySelector(".lookup .sense")`));
const lookup = () => app.js(`document.querySelector(".lookup").innerText`);
const vietnamese = await lookup();
check("新しい in Vietnamese", vietnamese.includes("tính từ đuôi い") && vietnamese.includes("hiện đại") && vietnamese.includes("Dịch máy") && !vietnamese.includes("up-to-date"), vietnamese);
await app.click(".lookup .meaning");
await wait(300);
const written = await app.js(`document.querySelector(".lookup .field").value`);
check("a pressed meaning is the learner's own", written === "mới", written);
await app.click(".lookup .sense-foot .link-btn");
await wait(300);
check("English is one press away", (await lookup()).includes("up-to-date"));
await app.picture("lookup");

// ---------- tray, start with Windows, reminder (#24) ----------

// For an administrator, which GitHub's account is, the entry is for the whole computer.
const RUN = ":\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const startsWithWindows = (name = "Torii") => powershell(`foreach ($root in 'HKCU', 'HKLM') { (Get-ItemProperty ($root + '${RUN}') -ErrorAction SilentlyContinue).${name} }`);
await app.go("#/settings/learning");
await app.click(`[aria-label="Mở cùng Windows"]`);
await wait(1000);
check("Windows starts it hidden", startsWithWindows().includes("--hidden"), startsWithWindows());
await app.click(`[aria-label="Đóng cửa sổ thì thu xuống khay"]`);
await wait(1000);
await app.click(`.win-close`);
await wait(1500);
check("closing leaves it in the tray", app.running && !(await app.window("is_visible")));
const second = spawn(exe, [], { stdio: "ignore" });
await wait(5000);
check("a second start brings the window back and ends", second.exitCode !== null && (await app.window("is_visible")), second.exitCode);
await app.kill();
// As it was left there when the app was called Fukikae (ADR 0019).
powershell(`foreach ($root in 'HKCU', 'HKLM') { if (-not (Test-Path ($root + '${RUN}'))) { New-Item -Force ($root + '${RUN}') | Out-Null }; Set-ItemProperty ($root + '${RUN}') 'Fukikae' '"${exe}" --hidden' }`);
app = await App.start("--hidden");
await wait(2000);
check("under its present name only", startsWithWindows("Fukikae") === "" && startsWithWindows().includes("--hidden"));
check("started with Windows it waits in the tray", app.running && !(await app.window("is_visible")));

const study = await app.call("study", { id: source });
await app.call("save_word", { lemma: "お寺", reading: "おてら", meaningVi: "ngôi chùa", lineId: study.lines[0].id, atMs: null });
check("a Card is due", (await app.call("review_queue")).length === 1);
await app.call("set_setting", { key: "reminder_time", value: "00:00" });
await app.call("set_setting", { key: "reminder", value: "on" });
const toasts = () => powershell(`[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null; @([Windows.UI.Notifications.ToastNotificationManager]::History.GetHistory('app.fukikae.desktop')).Count`);
await wait(75_000);
const log = readFileSync(join(data, "logs", "torii.log"), "utf8");
check("it reminded once, although it looked twice", toasts() === "1" && !log.includes("thông báo nhắc ôn"), toasts());
await app.go("#/settings/learning");
await app.click(`[aria-label="Đóng cửa sổ thì thu xuống khay"]`);
await wait(1500);
check("without the tray the window comes back", await app.window("is_visible"));
await app.click(`[aria-label="Mở cùng Windows"]`);
await wait(1000);
check("Windows no longer starts it", startsWithWindows() === "");
await app.go("#/review");
await wait(1000);
await app.picture("review");
await app.click(`.win-close`);
await until("the app to end", () => !app.running).catch(() => {});
check("closing without the tray ends it", !app.running);

if (failed) {
  console.log(`${failed} WRONG`);
  process.exit(1);
}
process.exit(0);
