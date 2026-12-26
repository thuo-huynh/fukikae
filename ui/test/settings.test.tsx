import { act, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { fails, openApp } from "./app";

test("mỗi thẻ có địa chỉ riêng, bấm thẻ thì địa chỉ đổi theo", async () => {
  const { user } = await openApp("#/settings/data");
  expect(screen.getByRole("tab", { name: "Dữ liệu" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByText("C:\\data")).toBeTruthy();

  await user.click(screen.getByRole("tab", { name: "Phụ đề" }));
  await act(async () => window.dispatchEvent(new HashChangeEvent("hashchange")));
  expect(location.hash).toBe("#/settings/subtitles");
  expect(screen.getByRole("tabpanel", { name: "Phụ đề" })).toBeTruthy();
});

test("địa chỉ Cài đặt cũ hoặc lạ mở thẻ Giao diện", async () => {
  await openApp("#/settings");
  expect(screen.getByRole("tabpanel", { name: "Giao diện" })).toBeTruthy();
});

test("câu mẫu có furigana, đủ Grammar role và nhãn Dịch máy", async () => {
  await openApp("#/settings/look");
  const sample = within(screen.getByRole("group", { name: "Câu mẫu" }));
  expect(sample.getByText("てら")).toBeTruthy();
  for (const role of ["chủ ngữ", "động từ", "cụm cố định", "trợ từ"]) expect(sample.getAllByTitle(new RegExp(role)).length).toBeGreaterThan(0);
  expect(sample.getByText("Dịch máy")).toBeTruthy();
});

test("nhóm lựa chọn đi được bằng phím mũi tên", async () => {
  const { user, calls } = await openApp("#/settings/subtitles");
  screen.getByRole("radio", { name: "Vừa" }).focus();
  await user.keyboard("{ArrowRight}");
  expect(calls("set_setting")).toEqual([{ key: "ja_size", value: "l" }]);
  expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Lớn" }));
});

test("tắt furigana mặc định bằng công tắc", async () => {
  const { user, calls } = await openApp("#/settings/subtitles");
  await user.click(screen.getByRole("switch", { name: /furigana/ }));
  expect(calls("set_setting")).toEqual([{ key: "default_furigana", value: "off" }]);
});

test("khôi phục hỏi lại trước, rồi nạp cả cài đặt trong bản sao lưu", async () => {
  let restored = false;
  const { user, calls } = await openApp("#/settings/data", {
    "plugin:dialog|open": "D:\\cu.sqlite",
    settings: () => (restored ? [["theme", "light"]] : []),
    restore_backup: () => void (restored = true),
  });
  await user.click(screen.getByRole("button", { name: "Nhập" }));
  expect(calls("restore_backup")).toEqual([]);
  await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Thay dữ liệu" }));
  expect(await screen.findByText("Đã khôi phục dữ liệu")).toBeTruthy();
  expect(document.documentElement.style.getPropertyValue("--bg")).toBe("#F1F2F7");
});

test("xoá một Model hỏi lại trước", async () => {
  const { user, calls } = await openApp("#/settings/models");
  await user.click((await screen.findAllByRole("button", { name: "Xoá" }))[0]);
  await user.click(await screen.findByRole("button", { name: "Xoá mô hình" }));
  expect(calls("model_remove")).toEqual([{ id: "speech" }]);
});

test("mở trang góp ý từ thẻ Dữ liệu", async () => {
  const { user, calls } = await openApp("#/settings/data");
  await user.click(screen.getByRole("button", { name: "Viết góp ý" }));
  expect(calls("open_feedback")).toHaveLength(1);
});

test("không mở được trình duyệt thì chỉ địa chỉ trang góp ý", async () => {
  const { user } = await openApp("#/settings/data", { open_feedback: fails("no browser") });
  await user.click(screen.getByRole("button", { name: "Viết góp ý" }));
  expect(await screen.findByText(/torii-app-lovat\.vercel\.app\/gop-y/)).toBeTruthy();
});
