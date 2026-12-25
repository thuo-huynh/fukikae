import { screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { fails, openApp } from "./app";
import { home, item, LINES } from "./fixtures";

const shelf = () => screen.queryAllByRole("link").filter((a) => a.closest('ul[aria-label="Thư viện"]')).map((a) => a.querySelector("b")!.textContent);
const many = home({
  library: [
    item({ id: 1, title: "Đi chùa ở Kyoto" }),
    item({ id: 2, title: "ドラえもん 03", kind: "youtube", progressIdx: null, lastStudiedAt: null }),
    item({ id: 3, title: "Chuyện chùa cổ", kind: "pdf", durationMs: null }),
  ],
});

test("tìm theo tên không cần dấu và lọc theo loại cùng lúc", async () => {
  const { user } = await openApp("#/library", { home: many });
  expect(shelf()).toEqual(["Đi chùa ở Kyoto", "ドラえもん 03", "Chuyện chùa cổ"]);
  const find = screen.getByRole("searchbox", { name: "Tìm bài theo tên" });
  await user.type(find, "chua");
  expect(shelf()).toEqual(["Đi chùa ở Kyoto", "Chuyện chùa cổ"]);
  await user.click(screen.getByRole("radio", { name: "PDF" }));
  expect(shelf()).toEqual(["Chuyện chùa cổ"]);
  await user.click(screen.getByRole("radio", { name: "YouTube" }));
  expect(screen.getByText("Không có bài nào khớp")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Hiện tất cả" }));
  expect(shelf()).toHaveLength(3);
  await user.type(find, "どら");
  expect(shelf()).toEqual(["ドラえもん 03"]);
});

test("PDF có bìa bằng chữ, video chưa có ảnh thì có bìa thay thế", async () => {
  const { container } = await openApp("#/library", { home: many });
  const covers = [...container.querySelectorAll(".source .cover")];
  expect(covers.map((c) => c.textContent)).toEqual(["", "", "Chuyện chùa cổ"]);
  expect(covers[0].querySelector("svg")).toBeTruthy();
});

test("xoá có hỏi lại, và nói Saved word vẫn còn", async () => {
  const { user, calls } = await openApp("#/library", { home: many });
  await user.click(screen.getByRole("button", { name: "Xoá Đi chùa ở Kyoto khỏi thư viện" }));
  const dialog = within(screen.getByRole("alertdialog"));
  expect(dialog.getByText(/Từ đã lưu và thẻ ôn vẫn được giữ/)).toBeTruthy();
  await user.click(dialog.getByRole("button", { name: "Xoá" }));
  expect(calls("delete_source")).toEqual([{ id: 1 }]);
  expect(await screen.findByText(/Từ đã lưu vẫn còn/)).toBeTruthy();
});

test("trang chủ mở lại đúng Line đang học dở", async () => {
  await openApp("#/home", { home: home({ library: [item({ lastStudiedAt: "2026-12-24T10:00:00Z", progressIdx: 1 })], current: LINES[1] }) });
  const now = within(screen.getByRole("region", { name: "Học tiếp" }));
  expect(now.getByText(/Có điều mới để khám phá/)).toBeTruthy();
  expect(now.getByText("Dịch máy")).toBeTruthy();
  expect(now.getByText(/Câu 2 \/ 3, dừng ở 0:07/)).toBeTruthy();
  expect(now.getByText("京都の古いお寺")).toBeTruthy();
  expect(now.getByRole("link", { name: "Học tiếp" })).toHaveProperty("hash", "#/study/1/12");
});

test("chưa học bài nào thì gợi ý bài mới nhất", async () => {
  await openApp("#/home", { home: home({ library: [item({ id: 4, lastStudiedAt: null, progressIdx: null })], current: LINES[0] }) });
  const now = within(screen.getByRole("region", { name: "Bài mới nhất" }));
  expect(now.getByRole("link", { name: "Bắt đầu học" })).toHaveProperty("hash", "#/study/4");
});

test("ôn hôm nay: còn thẻ thì có lối vào, hết thì nói đã xong", async () => {
  const { goTo } = await openApp("#/home", { home: home({ dueCount: 5 }) });
  expect(screen.getByRole("link", { name: "Ôn 5 thẻ" })).toHaveProperty("hash", "#/review");
  await goTo("#/settings");
  document.body.innerHTML = "";
  await openApp("#/home", { home: home({ dueCount: 0, dueWords: [] }) });
  expect(screen.getByText(/Đã ôn xong/)).toBeTruthy();
});

test("link sai thì báo ngay dưới ô nhập và giữ chữ đã gõ", async () => {
  const { user } = await openApp("#/home", { add_youtube: fails("Link này không phải video YouTube.") });
  const link = screen.getByRole("textbox", { name: "Link YouTube" }) as HTMLInputElement;
  await user.type(link, "https://vi.du/abc{Enter}");
  expect((await screen.findByRole("alert")).textContent).toBe("Link này không phải video YouTube.");
  expect(link.value).toBe("https://vi.du/abc");
});

test("dán văn bản: lỗi thì hộp vẫn mở và giữ chữ, được thì sang bài mới", async () => {
  let bad = true;
  const { user, calls } = await openApp("#/home", {
    add_text: () => {
      if (bad) throw "Không thấy câu tiếng Nhật nào.";
      return 8;
    },
  });
  await user.click(screen.getByRole("button", { name: "Dán văn bản" }));
  const dialog = within(screen.getByRole("dialog", { name: "Dán văn bản tiếng Nhật" }));
  const body = dialog.getByRole("textbox", { name: "Nội dung" }) as HTMLTextAreaElement;
  expect(document.activeElement).toBe(body);
  await user.type(body, "abc");
  await user.click(dialog.getByRole("button", { name: "Mở để học" }));
  expect((await dialog.findByRole("alert")).textContent).toBe("Không thấy câu tiếng Nhật nào.");
  expect(body.value).toBe("abc");
  bad = false;
  await user.click(dialog.getByRole("button", { name: "Mở để học" }));
  expect(calls("add_text")).toHaveLength(2);
  expect(location.hash).toBe("#/study/8");
});

test("lần đầu mở app thì thấy màn chào đúng với tính năng hiện có", async () => {
  await openApp("#/home", { home: home({ dueCount: 0, dueWords: [], library: [], current: null }) });
  expect(screen.getByRole("heading", { name: "Học tiếng Nhật từ thứ bạn thích xem" })).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "Link YouTube" })).toBeTruthy();
  expect(document.body.textContent).toMatch(/app tự nghe và tạo/);
  expect(document.body.textContent).not.toMatch(/bản sau/);
});
