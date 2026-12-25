import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { openApp } from "./app";

const buttons = () => within(screen.getByRole("group", { name: "Cửa sổ" }));

test("the app draws the window's buttons itself, on every screen", async () => {
  const { user, calls, goTo } = await openApp("#/home");
  await user.click(buttons().getByRole("button", { name: "Thu nhỏ xuống thanh tác vụ" }));
  expect(calls("plugin:window|minimize")).toHaveLength(1);
  await user.click(buttons().getByRole("button", { name: "Phóng to cửa sổ" }));
  expect(calls("plugin:window|toggle_maximize")).toHaveLength(1);

  await goTo("#/study/1");
  await user.click(buttons().getByRole("button", { name: "Đóng" }));
  expect(calls("plugin:window|close")).toHaveLength(1);
});

test("a maximized window offers its old size back", async () => {
  await openApp("#/home", { "plugin:window|is_maximized": true });
  await waitFor(() => expect(buttons().getByRole("button", { name: "Khôi phục kích thước" })).toBeTruthy());
});

test("the window can be closed when a Source cannot be opened", async () => {
  await openApp("#/study/1", {
    study: () => {
      throw "Không đọc được nguồn này.";
    },
  });
  expect(buttons().getByRole("button", { name: "Đóng" })).toBeTruthy();
});
