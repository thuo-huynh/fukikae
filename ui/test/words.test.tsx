import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { currentLine, fails, openApp } from "./app";
import { LINES, saved } from "./fixtures";

afterEach(() => vi.useRealTimers());

const later = new Date(Date.now() + 3 * 86_400_000).toISOString();
const WORDS = [
  saved(),
  saved({ id: 6, lemma: "庭", reading: "にわ", meaningVi: "", dueAt: later, examples: [{ ...saved().examples[0], lineId: 13, ja: LINES[2].ja, atMs: 13_000 }, saved().examples[0]] }),
  saved({ id: 7, lemma: "道", reading: "みち", meaningVi: "đường đi", dueAt: later, examples: [] }),
];
const list = () => screen.getByRole("list", { name: "Từ đã lưu" });
const shown = () => within(list()).getAllByRole("listitem").map((li) => li.querySelector("b")!.textContent);
const open = (answers = {}) => openApp("#/words", { saved_words: () => WORDS, ...answers });

test("vào từ thanh bên, tìm bằng chữ Nhật, cách đọc hoặc nghĩa không dấu", async () => {
  const { user, goTo } = await open();
  await goTo("#/home");
  await user.click(screen.getByRole("link", { name: "Từ đã lưu" }));
  await screen.findByRole("list", { name: "Từ đã lưu" });
  expect(shown()).toEqual(["発見", "庭", "道"]);
  const box = screen.getByRole("searchbox", { name: "Tìm từ đã lưu" });
  for (const [typed, word] of [["発", "発見"], ["ニワ", "庭"], ["duong", "道"], ["phat hien", "発見"]]) {
    await user.clear(box);
    await user.type(box, typed);
    expect(shown()).toEqual([word]);
  }
  await user.clear(box);
  await user.type(box, "zzz");
  expect(screen.getByText("Không có từ nào khớp")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Hiện tất cả" }));
  expect(shown()).toHaveLength(3);
});

test("lọc từ đến hạn và từ chưa ghi nghĩa, có số lượng", async () => {
  const { user } = await open();
  expect(screen.getByRole("radio", { name: "Tất cả 3" })).toBeTruthy();
  await user.click(screen.getByRole("radio", { name: "Đến hạn ôn 1" }));
  expect(shown()).toEqual(["発見"]);
  await user.click(screen.getByRole("radio", { name: "Chưa ghi nghĩa 1" }));
  expect(shown()).toEqual(["庭"]);
});

test("sửa nghĩa tại chỗ: Enter lưu, Esc bỏ", async () => {
  const { user, calls } = await open();
  await user.click(screen.getByRole("button", { name: "Sửa nghĩa 庭" }));
  await user.keyboard("khu vườn{Escape}");
  expect(calls("set_meaning")).toEqual([]);
  expect(within(list()).getByText("Chưa ghi nghĩa")).toBeTruthy();

  await user.click(screen.getByRole("button", { name: "Sửa nghĩa 庭" }));
  await user.keyboard("khu vườn {Enter}");
  expect(calls("set_meaning")).toEqual([{ id: 6, meaningVi: "khu vườn" }]);
  expect(await within(list()).findByText("khu vườn")).toBeTruthy();
});

test("không lưu được nghĩa thì nói lý do và giữ chữ đang gõ", async () => {
  const { user } = await open({ set_meaning: fails("Không ghi được vào ổ đĩa.") });
  await user.click(screen.getByRole("button", { name: "Sửa nghĩa 庭" }));
  await user.keyboard("khu vườn{Enter}");
  expect(await screen.findByText("Không ghi được vào ổ đĩa.")).toBeTruthy();
  expect((screen.getByLabelText("Nghĩa của 庭") as HTMLInputElement).value).toBe("khu vườn");
});

test("xoá rồi hoàn tác thì chưa có gì bị xoá", async () => {
  const { user, calls } = await open();
  await user.click(screen.getByRole("button", { name: "Xoá 庭" }));
  expect(shown()).toEqual(["発見", "道"]);
  await user.click(screen.getByRole("button", { name: "Hoàn tác" }));
  await waitFor(() => expect(shown()).toEqual(["発見", "庭", "道"]));
  expect(calls("unsave")).toEqual([]);
});

test("xoá thật khi hết giờ hoàn tác, hoặc khi xoá tiếp từ khác", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const { user, calls, goTo } = await open();
  await user.click(screen.getByRole("button", { name: "Xoá 庭" }));
  await user.click(screen.getByRole("button", { name: "Xoá 道" }));
  expect(calls("unsave")).toEqual([{ id: 6 }]);
  await goTo("#/library");
  await act(async () => vi.advanceTimersByTime(6000));
  expect(calls("unsave")).toEqual([{ id: 6 }, { id: 7 }]);
});

test("mỗi ví dụ mở đúng bài và đúng câu", async () => {
  const { user } = await open();
  await user.click(screen.getByRole("button", { name: "Thêm 1 câu" }));
  const [first] = within(list()).getAllByRole("link", { name: /庭が静かなんです/ });
  await user.click(first);
  expect((await currentLine()).textContent).toContain("Khu vườn rất yên tĩnh.");
});

test("từ có bài gốc đã xoá vẫn hiện bình thường", async () => {
  await open();
  expect(within(list()).getByText("Bài gốc đã được xoá")).toBeTruthy();
});

test("chưa lưu từ nào thì chỉ cách lưu", async () => {
  await open({ saved_words: [] });
  expect(screen.getByText("Chưa lưu từ nào")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Mở thư viện" })).toBeTruthy();
});
