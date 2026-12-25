import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { currentLine, fails, openApp } from "./app";
import { video } from "./media";

test("bấm một Line trong danh sách thì sang Line đó và video tua theo", async () => {
  const { user } = await openApp("#/study/1");
  expect(await currentLine()).toHaveProperty("textContent", expect.stringContaining("Hôm nay mình đã đi."));

  await user.click(within(screen.getByRole("list", { name: "Các câu" })).getByText("Khu vườn rất yên tĩnh."));

  expect((await currentLine()).textContent).toContain("Khu vườn rất yên tĩnh.");
  expect(video().currentTime).toBe(13);
});

test("tra một từ rồi lưu kèm nghĩa của mình và câu đang học", async () => {
  const { user, calls } = await openApp("#/study/1/13");
  await user.click(within(await currentLine()).getByRole("button", { name: /庭/ }));
  expect(await screen.findByText(/garden; yard/)).toBeTruthy();

  await user.type(screen.getByLabelText(/Nghĩa .*của bạn/), "khu vườn");
  await user.click(screen.getByRole("button", { name: "Lưu từ" }));

  expect(calls("save_word")).toEqual([{ lemma: "庭", reading: "にわ", meaningVi: "khu vườn", lineId: 13, atMs: 13_000 }]);
  expect(await screen.findByText(/Đã lưu 庭/)).toBeTruthy();
});

test("lật một Card rồi chấm", async () => {
  const { user, calls } = await openApp("#/review");
  await screen.findByRole("button", { name: /Hiện đáp án/ });
  expect(screen.queryByText("phát hiện")).toBeNull();

  await user.keyboard(" ");
  expect(await screen.findByText("phát hiện")).toBeTruthy();
  await user.keyboard("3");

  await waitFor(() => expect(calls("grade")).toEqual([{ id: 5, grade: "Good" }]));
  expect(await screen.findByText(/Xong 1 thẻ/)).toBeTruthy();
});

test("đổi một cài đặt thì lưu ngay", async () => {
  const { user, calls } = await openApp("#/settings/subtitles");
  await user.click(await screen.findByRole("radio", { name: "Rất lớn" }));
  expect(calls("set_setting")).toEqual([{ key: "ja_size", value: "xl" }]);
  expect(screen.getByRole("radio", { name: "Rất lớn" }).getAttribute("aria-checked")).toBe("true");
});

test("phím tắt đổi câu, nhưng không chạy khi đang gõ chữ", async () => {
  const { user } = await openApp("#/study/1");
  await currentLine();
  await user.keyboard("d");
  expect((await currentLine()).textContent).toContain("Có điều mới để khám phá.");

  await user.type(screen.getByRole("searchbox", { name: /Tìm trong phụ đề/ }), "d");
  expect((await currentLine()).textContent).toContain("Có điều mới để khám phá.");
});

test("lệnh lưu từ bị lỗi thì hiện câu lỗi tiếng Việt", async () => {
  const { user } = await openApp("#/study/1/13", { save_word: fails("Không ghi được vào ổ đĩa.") });
  await user.click(within(await currentLine()).getByRole("button", { name: /庭/ }));
  await screen.findByText(/garden; yard/);
  await user.click(screen.getByRole("button", { name: "Lưu từ" }));
  expect(await screen.findByText("Không ghi được vào ổ đĩa.")).toBeTruthy();
});

test("không mở được một Source thì nói lý do và có lối về", async () => {
  await openApp("#/study/9", { study: fails("Không tìm thấy bài học này.") });
  expect((await screen.findByRole("alert")).textContent).toContain("Không tìm thấy bài học này.");
  expect(screen.getByRole("link", { name: "Về trang chủ" })).toBeTruthy();
});
