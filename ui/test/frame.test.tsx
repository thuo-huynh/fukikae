import { act, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { fails, openApp } from "./app";
import { home, item } from "./fixtures";

const nav = () => within(screen.getByRole("navigation", { name: "Điều hướng chính" }));
const drop = (paths: string[]) => ({ paths, position: { x: 0, y: 0 } });

test("thanh bên có số thẻ đến hạn và bài mở gần đây", async () => {
  await openApp("#/settings/look", { home: home({ dueCount: 7, library: [item({ title: "Anime 3", progressIdx: 1, lineCount: 4 })] }) });
  expect(nav().getByRole("link", { name: /Ôn tập.*7 thẻ đến hạn/ })).toBeTruthy();
  expect(nav().getByRole("link", { name: /Anime 3.*50%/ })).toHaveProperty("hash", "#/study/1");
  expect(nav().getByRole("link", { name: "Cài đặt" }).getAttribute("aria-current")).toBe("page");
});

test("thu gọn bằng nút hoặc Ctrl+B, vẫn còn tên, và được nhớ", async () => {
  const { user, calls } = await openApp("#/home");
  await user.click(screen.getByRole("button", { name: "Thu gọn thanh bên" }));
  expect(calls("set_setting")).toEqual([{ key: "sidebar", value: "closed" }]);
  expect(nav().getByRole("link", { name: "Thư viện" }).title).toBe("Thư viện");
  expect(nav().queryByText("Mở gần đây")).toBeNull();
  await user.keyboard("{Control>}b{/Control}");
  expect(calls("set_setting").at(-1)).toEqual({ key: "sidebar", value: "open" });
  expect(nav().getByText("Mở gần đây")).toBeTruthy();
});

test("kéo file vào cửa sổ ở bất cứ màn nào cũng mở được", async () => {
  const { emit, calls } = await openApp("#/review", { import_files: 9, study: fails("dừng ở đây") });
  await emit("tauri://drag-enter", drop(["C:\\a.mp4"]));
  expect(screen.getByText(/Thả video, phụ đề hoặc PDF vào đây/)).toBeTruthy();
  await emit("tauri://drag-drop", drop(["C:\\a.mp4", "C:\\a.srt"]));
  expect(calls("import_files")).toEqual([{ paths: ["C:\\a.mp4", "C:\\a.srt"] }]);
  expect(location.hash).toBe("#/study/9");
});

test("lần trước bị tắt đột ngột thì nói và mở được nhật ký", async () => {
  const { user, calls } = await openApp("#/home", { interrupted: ["dịch máy, bài 3"] });
  const note = within(await screen.findByRole("alert"));
  expect(note.getByText("dịch máy, bài 3")).toBeTruthy();
  await user.click(note.getByRole("button", { name: "Mở nhật ký" }));
  expect(calls("open_logs")).toHaveLength(1);
  await user.click(note.getByRole("button", { name: "Đóng" }));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("đọc thư viện bị lỗi thì nói lỗi và thử lại được", async () => {
  let broken = true;
  const { user } = await openApp("#/home", {
    home: () => {
      if (broken) throw "Không đọc được cơ sở dữ liệu.";
      return home();
    },
  });
  expect(screen.getByRole("alert").textContent).toContain("Không đọc được cơ sở dữ liệu.");
  broken = false;
  await user.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(await screen.findByRole("link", { name: "Học tiếp" })).toBeTruthy();
});

test("hộp xác nhận giữ bàn phím bên trong, Esc đóng và trả lại chỗ cũ", async () => {
  const { user, calls } = await openApp("#/library");
  const trash = screen.getByRole("button", { name: /^Xoá .* khỏi thư viện$/ });
  await user.click(trash);
  const dialog = within(screen.getByRole("alertdialog"));
  await user.tab();
  expect(document.activeElement).toBe(dialog.getByRole("button", { name: "Giữ lại" }));
  await user.tab();
  expect(document.activeElement).toBe(dialog.getByRole("button", { name: "Xoá" }));
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(document.activeElement).toBe(trash);
  expect(calls("delete_source")).toEqual([]);
});

test("ảnh bìa vừa xong thì hiện ra, không phải mở lại màn", async () => {
  let cover: string | null = null;
  const { emit, container } = await openApp("#/library", { home: () => home({ library: [item({ cover })] }) });
  expect(container.querySelector("main img")).toBeNull();
  cover = "C:\\cache\\covers\\1.jpg";
  await emit("cover-ready", 1);
  await act(async () => {});
  expect(container.querySelector<HTMLImageElement>("main img")!.src).toContain("1.jpg");
});
