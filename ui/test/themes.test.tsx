import { act, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { openApp } from "./app";
import { windowsIsDark } from "./setup";

/** WCAG 2.x contrast, written out here so the app's own sums are checked by someone else. */
function contrast(a: string, b: string) {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const onPage = (name: string) => document.documentElement.style.getPropertyValue(name);

const THEMES = ["Đêm", "Volt", "Mây đêm", "AMOLED", "Cực quang", "Tử đằng", "Sepia", "Grafit", "Nord", "Ngày", "Giấy", "Pastel", "Tuyết"];
const tile = (name: string) => within(screen.getByRole("group", { name: "Theme" })).getByRole("button", { name: new RegExp(`^${name},`) });

test("người mới mở app thì thấy theme Đêm", async () => {
  await openApp("#/home");
  expect(onPage("--bg")).toBe("#0B0A0E");
  expect(onPage("color-scheme")).toBe("dark");
});

test("bấm một theme thì cả app đổi màu ngay và lựa chọn được lưu", async () => {
  const { user, calls } = await openApp("#/settings/look");
  await user.click(tile("Giấy"));
  expect(onPage("--bg")).toBe("#F6F1E9");
  expect(onPage("color-scheme")).toBe("light");
  expect(calls("set_setting")).toEqual([
    { key: "theme_day", value: "paper" },
    { key: "theme", value: "light" },
  ]);
  expect(calls("paint_window").at(-1)).toEqual({ color: "#F6F1E9" });
});

test("mở lại app thì có đúng theme đã chọn", async () => {
  await openApp("#/home", { settings: [["theme", "light"], ["theme_day", "snow"]] });
  expect(onPage("--bg")).toBe("#ECEFF4");
});

test("theo Windows thì đổi giữa theme ngày và theme đêm đã chọn, không cần mở lại", async () => {
  await openApp("#/home", { settings: [["theme", "system"], ["theme_night", "nord"], ["theme_day", "pastel"]] });
  expect(onPage("--bg")).toBe("#F5F1FA");
  act(() => windowsIsDark(true));
  expect(onPage("--bg")).toBe("#2E3440");
  act(() => windowsIsDark(false));
  expect(onPage("--bg")).toBe("#F5F1FA");
});

test("đang theo Windows, chọn theme đêm không làm mất chế độ đó", async () => {
  const { user, calls } = await openApp("#/settings/look", { settings: [["theme", "system"]] });
  await user.click(tile("Volt"));
  expect(calls("set_setting")).toEqual([{ key: "theme_night", value: "volt" }]);
  expect(screen.getByRole("radio", { name: "Theo Windows" }).getAttribute("aria-checked")).toBe("true");
});

test("Rust từ chối thì trả lại lựa chọn cũ và nói lý do", async () => {
  const { user } = await openApp("#/settings/look", {
    set_setting: () => {
      throw "Cài đặt không hợp lệ: theme=light";
    },
  });
  await user.click(screen.getByRole("radio", { name: "Sáng" }));
  expect(await screen.findByText("Cài đặt không hợp lệ: theme=light")).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Tối" }).getAttribute("aria-checked")).toBe("true");
});

/** `share` of `a` painted over `b`, as the browser does it. */
function over(a: string, b: string, share: number) {
  const at = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(at(a, i) * share + at(b, i) * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
}

describe.each(["off", "soft", "medium", "strong"])("chữ đọc được khi ánh nền là %s", (glow) => {
  test.each(THEMES)("%s", async (name) => {
    const { user } = await openApp("#/settings/look", { settings: [["glow", glow]] });
    await user.click(tile(name));
    const [bg, surface] = [onPage("--bg"), onPage("--surface")];
    const [one, two] = [1, 2].map((n) => [onPage(`--glow-${n}`), parseFloat(onPage(`--glow-${n}-a`)) / 100] as const);
    const under = { nền: bg, "bề mặt": surface, "ánh 1": over(one[0], bg, one[1]), "ánh 2": over(two[0], bg, two[1]), "hai ánh chồng nhau": over(two[0], over(one[0], bg, one[1]), two[1]) };
    for (const text of ["--ink", "--mute", "--accent-text", "--subject", "--verb", "--phrase", "--danger"])
      for (const [where, color] of Object.entries(under)) expect(contrast(onPage(text), color), `${text} trên ${where}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(onPage("--on-accent"), onPage("--accent"))).toBeGreaterThanOrEqual(4.5);
  });
});
