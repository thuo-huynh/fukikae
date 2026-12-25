import { act } from "@testing-library/react";
import { expect, test } from "vitest";
import source from "../../app/installer/ui/src/look.rs?raw";
import { BUILT_IN, contrast } from "../src/themes";
import { openApp } from "./app";
import { windowsIsDark } from "./setup";

const open = async (settings: [string, string][], answers = {}) => {
  const { calls } = await openApp("#/home", { settings, ...answers });
  return { calls, looks: () => calls("save_installer_look").map((a) => a.look) };
};

test("để lại cho bộ cài cả theme đêm, theme ngày và chế độ", async () => {
  const { looks } = await open([["theme", "system"], ["theme_night", "nord"], ["theme_day", "paper"], ["glow", "off"]]);
  expect(looks()).toHaveLength(1);
  expect(looks()[0].mode).toBe("system");
  expect(looks()[0].dark).toMatchObject({ background: "#2E3440", accent: "#88C0D0", glow1: "#2E3440" });
  expect(looks()[0].light).toMatchObject({ background: "#F6F1E9", accent: "#4F6300" });
  // Both kinds are in it already, so nothing changes with Windows.
  act(() => windowsIsDark(true));
  expect(looks()).toHaveLength(1);
});

test("theo cả theme tự tạo và màu nhấn tự chọn", async () => {
  const own = { ...BUILT_IN[0], id: "own-1", name: "Của tôi", bg: "#101820" };
  const { looks } = await open([["own_themes", JSON.stringify([own])], ["theme_night", "own-1"], ["accent", "own"], ["accent_color", "#FFD84D"]]);
  const { dark, light } = looks().at(-1);
  expect(dark).toMatchObject({ background: "#101820", accent: "#FFD84D" });
  expect(contrast(light.accent, light.background)).toBeGreaterThanOrEqual(4.5);
});

test("không ghi được thì app vẫn mở bình thường", async () => {
  await open([], { save_installer_look: () => { throw "đĩa đầy"; } });
  expect(document.body.textContent).not.toContain("đĩa đầy");
});

// The installer drops colours it finds hard to read (`reads` in look.rs), and then wears the default.
test.each(BUILT_IN.map((t) => [t.name, t] as const))("bộ cài đọc rõ theme %s ở mọi mức ánh nền", async (_, t) => {
  for (const glow of ["off", "soft", "medium", "strong"]) {
    const { looks } = await open([[t.kind === "dark" ? "theme_night" : "theme_day", t.id], ["glow", glow]]);
    const c = looks().at(-1)[t.kind];
    expect(c.background).toBe(t.bg);
    for (const on of [c.background, c.glow1, c.glow2]) for (const ink of [c.text, c.muted]) expect(contrast(ink, on)).toBeGreaterThanOrEqual(4);
    expect(contrast(c.onAccent, c.accent)).toBeGreaterThanOrEqual(4);
    expect(contrast(c.accent, c.background)).toBeGreaterThanOrEqual(3);
  }
});

test("màu mặc định trong bộ cài khớp với theme Đêm và Ngày", async () => {
  const fallback = (name: string) => {
    const fields = source.split(`const ${name}: Look = Look {`)[1].split("};")[0];
    return Object.fromEntries([...fields.matchAll(/(\w+): \[0x(\w\w), 0x(\w\w), 0x(\w\w)\]/g)].map(([, key, r, g, b]) => [key.replace("on_accent", "onAccent"), `#${r}${g}${b}`.toUpperCase()]));
  };
  const { looks } = await open([]);
  expect(looks().at(-1).dark).toEqual(fallback("NIGHT"));
  expect(looks().at(-1).light).toEqual(fallback("DAY"));
});
