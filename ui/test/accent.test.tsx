import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { currentLine, openApp } from "./app";

function contrast(a: string, b: string) {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const onPage = (name: string) => document.documentElement.style.getPropertyValue(name);
const NIGHTS = ["night", "volt", "cloud", "amoled", "aurora", "wisteria", "sepia", "graphite", "nord"];
const DAYS = ["day", "paper", "pastel", "snow"];

test("tự chọn màu nhấn: màu gợi ý và ô chọn màu", async () => {
  const { user, calls } = await openApp("#/settings/look");
  await user.click(within(screen.getByRole("radiogroup", { name: "Màu nhấn" })).getByRole("radio", { name: "Tự chọn" }));
  await user.click(screen.getByRole("button", { name: "Xanh lá" }));
  expect(onPage("--accent")).toBe("#6BE58F");
  fireEvent.input(screen.getByLabelText("Chọn màu khác"), { target: { value: "#ffcc00" } });
  expect(onPage("--accent")).toBe("#FFCC00");
  expect(calls("set_setting")).toEqual([{ key: "accent", value: "own" }, { key: "accent_color", value: "#6BE58F" }, { key: "accent_color", value: "#FFCC00" }]);
});

describe.each(["#FFFFFF", "#000000", "#FFFDF0", "#020210", "#7A7A7A", "#FFD84D"])("màu tự chọn %s vẫn đọc được", (color) => {
  test.each([...NIGHTS, ...DAYS])("theme %s", async (id) => {
    const day = DAYS.includes(id);
    await openApp("#/home", { settings: [["accent", "own"], ["accent_color", color], ["theme", day ? "light" : "dark"], [day ? "theme_day" : "theme_night", id]] });
    for (const on of ["--bg", "--surface"]) {
      expect(contrast(onPage("--accent"), onPage(on))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(onPage("--accent-text"), onPage(on))).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(onPage("--on-accent"), onPage("--accent"))).toBeGreaterThanOrEqual(4.5);
  });
});

test("màu phải chỉnh thì app nói đã chỉnh; màu dễ đọc thì giữ nguyên và không nói gì", async () => {
  const { unmount } = await openApp("#/settings/look", { settings: [["accent", "own"], ["accent_color", "#101040"]] });
  expect(screen.getByText(/khó đọc trên theme Đêm nên app chỉnh thành/).textContent).toContain(onPage("--accent"));
  unmount();
  await openApp("#/settings/look", { settings: [["accent", "own"], ["accent_color", "#FFD84D"]] });
  expect(onPage("--accent")).toBe("#FFD84D");
  expect(screen.queryByText(/app chỉnh thành/)).toBeNull();
});

test("theo video: có màu khi đang học, rời màn học thì về màu của theme", async () => {
  const { goTo, calls } = await openApp("#/study/1", { settings: [["accent", "video"]], cover_color: "#6CC8FF" });
  await currentLine();
  await waitFor(() => expect(onPage("--accent")).toBe("#6CC8FF"));
  expect(calls("cover_color")).toEqual([{ sourceId: 1 }]);
  await goTo("#/home");
  expect(onPage("--accent")).toBe("#FF7A55");
});

test("bài không có ảnh hoặc ảnh gần như không màu thì dùng màu của theme", async () => {
  await openApp("#/study/1", { settings: [["accent", "video"]], cover_color: null });
  await currentLine();
  expect(onPage("--accent")).toBe("#FF7A55");
});
