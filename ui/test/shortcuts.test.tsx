import { screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { currentLine, openApp } from "./app";

const row = (name: string) => screen.getByRole("button", { name: new RegExp(`^Đổi phím cho ${name},`) });

test("đổi phím: có hiệu lực ngay, gợi ý trên nút đổi theo", async () => {
  const { user, calls, goTo } = await openApp("#/settings/keys");
  await user.click(row("Câu sau"));
  await user.keyboard("{Control>}{ArrowRight}{/Control}");
  expect(JSON.parse(calls("set_setting")[0].value)).toEqual({ next: "Ctrl+ArrowRight" });
  expect(row("Câu sau").textContent).toBe("Ctrl→");

  await goTo("#/study/1");
  const line = within(await currentLine());
  expect(line.getByText("Câu 1 / 3")).toBeTruthy();
  expect(screen.getByRole("button", { name: /Câu sau/ }).textContent).toContain("Ctrl →");
  await user.keyboard("d");
  expect(line.getByText("Câu 1 / 3")).toBeTruthy();
  await user.keyboard("{Control>}{ArrowRight}{/Control}");
  expect(line.getByText("Câu 2 / 3")).toBeTruthy();
});

test("phím đã có chủ thì nói tên thao tác đó và không lưu", async () => {
  const { user, calls } = await openApp("#/settings/keys");
  await user.click(row("Câu sau"));
  await user.keyboard("a");
  expect(screen.getByText("Phím A đang dùng cho “Câu trước”.")).toBeTruthy();
  await user.click(row("Câu sau"));
  await user.keyboard("1");
  expect(screen.getByText(/Phím 1 cố định/)).toBeTruthy();
  expect(calls("set_setting")).toEqual([]);
});

test("Esc huỷ khi đang ghi phím", async () => {
  const { user, calls } = await openApp("#/settings/keys");
  await user.click(row("Câu sau"));
  expect(row("Câu sau").textContent).toBe("Nhấn phím mới");
  await user.keyboard("{Escape}");
  expect(row("Câu sau").textContent).toBe("D");
  expect(calls("set_setting")).toEqual([]);
});

test("khôi phục mặc định", async () => {
  const { user, calls } = await openApp("#/settings/keys", { settings: [["shortcuts", '{"next":"J"}']] });
  expect(row("Câu sau").textContent).toBe("J");
  await user.click(screen.getByRole("button", { name: "Khôi phục mặc định" }));
  expect(row("Câu sau").textContent).toBe("D");
  expect(calls("set_setting")).toEqual([{ key: "shortcuts", value: "{}" }]);
});

test("dữ liệu phím hỏng thì dùng phím mặc định", async () => {
  await openApp("#/settings/keys", { settings: [["shortcuts", '{"next":']] });
  expect(row("Câu sau").textContent).toBe("D");
});

test("phím không chạy khi đang gõ chữ", async () => {
  const { user } = await openApp("#/study/1");
  const line = within(await currentLine());
  await user.type(screen.getByPlaceholderText("Tìm chữ trong phụ đề"), "ad");
  expect(line.getByText("Câu 1 / 3")).toBeTruthy();
});

test("Ctrl+= và Ctrl+- đổi cỡ giao diện, không vượt 150%", async () => {
  const { user, calls } = await openApp("#/home", { settings: [["ui_scale", "140"]] });
  await user.keyboard("{Control>}==={/Control}");
  expect(calls("set_zoom").at(-1)).toEqual({ percent: 150 });
  await user.keyboard("{Control>}-{/Control}");
  expect(calls("set_zoom").at(-1)).toEqual({ percent: 140 });
});
