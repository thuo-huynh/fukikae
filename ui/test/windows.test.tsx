import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { currentLine, fails, openApp } from "./app";
import { video } from "./media";

const sw = (name: string) => screen.getByRole("switch", { name });

test("nhắc ôn, khay và mở cùng Windows đều tắt khi mới cài", async () => {
  await openApp("#/settings/learning");
  for (const name of ["Nhắc ôn mỗi ngày", "Đóng cửa sổ thì thu xuống khay", "Mở cùng Windows"]) expect(sw(name).getAttribute("aria-checked")).toBe("false");
  expect(screen.getByText(/Chỉ nhắc khi app đang mở hoặc nằm ở khay hệ thống/)).toBeTruthy();
});

test("bật khay thì lưu rồi mới báo cho Windows", async () => {
  const { user, calls } = await openApp("#/settings/learning");
  await user.click(sw("Đóng cửa sổ thì thu xuống khay"));
  expect(calls("set_setting")).toEqual([{ key: "tray", value: "on" }]);
  expect(calls("follow_windows")).toHaveLength(1);
});

test("Windows từ chối thì nói lý do, lựa chọn vẫn giữ", async () => {
  const { user } = await openApp("#/settings/learning", { follow_windows: fails("Windows không cho phép mở cùng Windows: Access is denied.") });
  await user.click(sw("Mở cùng Windows"));
  expect(await screen.findByText(/Windows không cho phép/)).toBeTruthy();
  expect(sw("Mở cùng Windows").getAttribute("aria-checked")).toBe("true");
});

test("chọn giờ nhắc", async () => {
  const { user, calls } = await openApp("#/settings/learning");
  await user.click(sw("Nhắc ôn mỗi ngày"));
  fireEvent.change(screen.getByLabelText("Giờ nhắc ôn"), { target: { value: "07:15" } });
  expect(calls("set_setting")).toEqual([{ key: "reminder", value: "on" }, { key: "reminder_time", value: "07:15" }]);
});

test("bấm lời nhắc hoặc Ôn tập ở khay thì mở màn ôn", async () => {
  const { emit } = await openApp("#/home");
  await emit("open-review", null);
  expect(await screen.findByRole("button", { name: /Hiện đáp án/ })).toBeTruthy();
});

test("cửa sổ thu xuống khay thì video dừng", async () => {
  const { user, emit } = await openApp("#/study/1");
  await currentLine();
  await user.keyboard(" ");
  await waitFor(() => expect(video().paused).toBe(false));
  await emit("window-hidden", null);
  expect(video().paused).toBe(true);
});
