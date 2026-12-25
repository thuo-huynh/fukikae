import { fireEvent, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { openApp } from "./app";

const preview = () => within(screen.getByRole("group", { name: "Xem trước phụ đề" }));
const onPage = (name: string) => document.documentElement.style.getPropertyValue(name);

test("khung xem trước đổi theo mọi lựa chọn trong thẻ Phụ đề", async () => {
  const { user, calls } = await openApp("#/settings/subtitles");
  expect(preview().getByText("chủ ngữ")).toBeTruthy();
  await user.click(screen.getByRole("switch", { name: "Tô ngữ pháp khi mở bài" }));
  expect(preview().queryByText("chủ ngữ")).toBeNull();

  expect(preview().getByText("わたし")).toBeTruthy();
  await user.click(screen.getByRole("switch", { name: "Hiện furigana khi mở bài" }));
  expect(preview().queryByText("わたし")).toBeNull();

  await user.click(screen.getByRole("radio", { name: "Gốc" }));
  expect(preview().queryByText(/ngôi chùa cổ/)).toBeNull();
  await user.click(screen.getByRole("radio", { name: "Bản dịch" }));
  expect(preview().getByText(/ngôi chùa cổ/)).toBeTruthy();
  expect(preview().queryByText("古い")).toBeNull();

  await user.click(screen.getByRole("radio", { name: "Mincho" }));
  expect(onPage("--jp")).toMatch(/^"BIZ UDPMincho"/);
  await user.click(screen.getByRole("radio", { name: "Lớn" }));
  expect(document.documentElement.dataset.jaSize).toBe("l");
  await user.click(screen.getByRole("switch", { name: "Tự dịch câu chưa có bản Việt" }));
  expect(calls("set_setting").map((c) => `${c.key}=${c.value}`)).toEqual(["default_roles=off", "default_furigana=off", "default_view=jp", "default_view=vi", "ja_font=mincho", "ja_size=l", "auto_translate=off"]);
});

test("nhãn Dịch máy luôn hiện ở khung xem trước và không có công tắc tắt", async () => {
  await openApp("#/settings/subtitles");
  expect(preview().getByText("Dịch máy")).toBeTruthy();
  expect(screen.queryByRole("switch", { name: /[Nn]hãn|Dịch máy/ })).toBeNull();
});

test("thói quen học được lưu ngay khi đổi", async () => {
  const { user, calls } = await openApp("#/settings/learning");
  fireEvent.change(screen.getByRole("slider", { name: "Tốc độ khi mở bài" }), { target: { value: "85" } });
  expect(screen.getByText("0,85×")).toBeTruthy();
  fireEvent.change(screen.getByRole("slider", { name: "Số lần lặp mỗi câu" }), { target: { value: "5" } });
  for (const name of ["Dừng video khi tra từ", "Dừng sau mỗi câu khi Shadowing", "Che các câu chưa nghe"]) await user.click(screen.getByRole("switch", { name }));
  expect(calls("set_setting").map((c) => `${c.key}=${c.value}`)).toEqual(["speed=85", "loops=5", "pause_on_lookup=off", "pause_after_line=off", "hide_unheard=off"]);
});

test("kiểu thanh thời gian có mẫu và áp dụng cho màn học", async () => {
  const { user, calls } = await openApp("#/settings/look");
  const kinds = screen.getByRole("radiogroup", { name: "Thanh thời gian" });
  expect(within(kinds).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Sóng", "Sóng yên", "Thẳng"]);
  await user.click(within(kinds).getByRole("radio", { name: "Thẳng" }));
  expect(calls("set_setting")).toEqual([{ key: "timeline", value: "line" }]);
});
