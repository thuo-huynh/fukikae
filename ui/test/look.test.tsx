import { act, fireEvent, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { openApp } from "./app";
import { video } from "./media";
import { windowIsHidden, windowsWantsLessMotion } from "./setup";

const onPage = (name: string) => document.documentElement.style.getPropertyValue(name);

test("bo góc áp dụng cho cả app và được nhớ", async () => {
  const { user, calls } = await openApp("#/settings/look");
  await user.click(screen.getByRole("radio", { name: "Vuông" }));
  for (const size of ["--r-s", "--r-m", "--r-l", "--r-full"]) expect(onPage(size)).toBe("0px");
  expect(calls("set_setting")).toEqual([{ key: "radius", value: "square" }]);
});

test("cỡ giao diện đổi bằng thanh kéo", async () => {
  const { calls } = await openApp("#/settings/look", { settings: [["ui_scale", "120"]] });
  expect(calls("set_zoom")).toEqual([{ percent: 120 }]);
  fireEvent.change(screen.getByRole("slider", { name: "Cỡ giao diện" }), { target: { value: "150" } });
  expect(calls("set_zoom").at(-1)).toEqual({ percent: 150 });
  expect(calls("set_setting")).toEqual([{ key: "ui_scale", value: "150" }]);
});

test("đổi font giao diện không đụng tới font tiếng Nhật", async () => {
  const { user } = await openApp("#/settings/look");
  await user.selectOptions(screen.getByRole("combobox", { name: "Font giao diện" }), "Segoe UI");
  expect(onPage("--ui")).toMatch(/^"Segoe UI"/);
  expect(onPage("--jp")).toBe("");
});

test("danh sách gọn làm thấp các dòng, theme nào cũng vậy", async () => {
  const { user } = await openApp("#/settings/look");
  const height = () => parseInt(onPage("--row-h"));
  const usual = height();
  await user.click(screen.getByRole("switch", { name: "Danh sách gọn" }));
  expect(height()).toBeLessThan(usual);
  await user.click(screen.getByRole("radio", { name: "Sáng" }));
  expect(height()).toBeLessThan(usual);
});

test("ánh nền chỉ chạy khi đang phát, cửa sổ hiện và Windows không giảm chuyển động", async () => {
  await openApp("#/study/1", { settings: [["glow_lap", "25"]] });
  await screen.findByRole("region", { name: "Câu đang phát" });
  expect(onPage("--glow-lap")).toBe("25s");
  expect(onPage("--motion")).toBe("paused");
  await act(async () => void video().play());
  expect(onPage("--motion")).toBe("running");
  act(() => windowIsHidden(true));
  expect(onPage("--motion")).toBe("paused");
  act(() => windowIsHidden(false));
  expect(onPage("--motion")).toBe("running");
  act(() => windowsWantsLessMotion(true));
  expect(onPage("--motion")).toBe("paused");
  act(() => windowsWantsLessMotion(false));
  await act(async () => video().pause());
  expect(onPage("--motion")).toBe("paused");
});

test("rời bài đang phát thì ánh nền dừng", async () => {
  const { goTo } = await openApp("#/study/1");
  await screen.findByRole("region", { name: "Câu đang phát" });
  await act(async () => void video().play());
  await goTo("#/home");
  expect(onPage("--motion")).toBe("paused");
});
