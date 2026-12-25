import { act, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { currentLine, fails, openApp } from "./app";

const NOTHING = { sources: [], lines: [], words: [] };
const FOUND = {
  sources: [{ id: 1, title: "京都の古いお寺", kind: "localVideo" }],
  lines: [{ id: 13, sourceId: 1, sourceTitle: "京都の古いお寺", ja: "庭が静かなんです。", vi: { text: "Khu vườn rất yên tĩnh.", machine: true }, startMs: 13_000 }],
  words: [{ id: 5, lemma: "発見", reading: "はっけん", meaningVi: "phát hiện" }],
};
const box = () => screen.getByRole("combobox", { name: /Tìm bài, câu/ });
const chosen = () => screen.getByRole("option", { selected: true });
const ctrlK = "{Control>}k{/Control}";

test("Ctrl+K mở được cả khi đang gõ ở ô khác; Esc đóng và trả con trỏ về", async () => {
  const { user } = await openApp("#/library", { search: NOTHING });
  const other = screen.getByRole("searchbox", { name: "Tìm bài theo tên" });
  await user.click(other);
  await user.keyboard(ctrlK);
  expect(document.activeElement).toBe(box());
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(other);
});

test("tìm bài, câu và từ; đi bằng mũi tên, Enter mở đúng câu", async () => {
  const { user, calls } = await openApp("#/home", { search: FOUND });
  await user.click(screen.getByRole("button", { name: /Tìm nhanh/ }));
  await user.type(box(), "vuon");
  expect(calls("search").at(-1)).toEqual({ text: "vuon" });
  const line = await screen.findByRole("option", { name: /庭が静か/ });
  expect(within(line).getByText("Dịch máy")).toBeTruthy();
  expect(chosen().textContent).toContain("発見");
  await user.keyboard("{ArrowDown}{ArrowDown}");
  expect(chosen()).toBe(line);
  await user.keyboard("{ArrowDown}{ArrowUp}{Enter}");
  expect((await currentLine()).textContent).toContain("Khu vườn rất yên tĩnh.");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("mở một từ thì vào màn Từ đã lưu ở đúng từ đó", async () => {
  const { user } = await openApp("#/home", { search: FOUND });
  await user.keyboard(ctrlK);
  await user.type(box(), "hakken");
  await user.click(await screen.findByRole("option", { name: /発見/ }));
  const row = await waitFor(() => within(screen.getByRole("list", { name: "Từ đã lưu" })).getByRole("listitem", { current: true }));
  expect(row.textContent).toContain("発見");
});

test("chọn theme thì đổi ngay, kể cả khác chế độ", async () => {
  const { user, calls } = await openApp("#/home", { search: NOTHING });
  await user.keyboard(ctrlK);
  await user.type(box(), "giay");
  await user.keyboard("{Enter}");
  await waitFor(() => expect(document.documentElement.style.getPropertyValue("--bg")).toBe("#F6F1E9"));
  expect(calls("set_setting")).toEqual([{ key: "theme_day", value: "paper" }, { key: "theme", value: "light" }]);
});

test("tìm trang và lệnh theo tên không dấu", async () => {
  const { user, calls } = await openApp("#/home", { search: NOTHING });
  await user.keyboard(ctrlK);
  await user.type(box(), "thu gon");
  await user.keyboard("{Enter}");
  await waitFor(() => expect(calls("set_setting")).toEqual([{ key: "sidebar", value: "closed" }]));
  await user.keyboard(ctrlK);
  await user.type(box(), "phim tat{Enter}");
  expect(await screen.findByRole("tab", { name: "Phím tắt", selected: true })).toBeTruthy();
});

test("kết quả của lần gõ cũ không đè lên lần gõ mới", async () => {
  const answers: Record<string, (f: unknown) => void> = {};
  const { user } = await openApp("#/home", { search: ({ text }: { text: string }) => new Promise((done) => (answers[text] = done)) });
  await user.keyboard(ctrlK);
  await user.type(box(), "ab");
  await act(async () => answers.ab({ ...NOTHING, words: [{ id: 1, lemma: "新", reading: "", meaningVi: "mới" }] }));
  await act(async () => answers.a({ ...NOTHING, words: [{ id: 2, lemma: "古", reading: "", meaningVi: "cũ" }] }));
  expect(screen.getByRole("option", { name: /新/ })).toBeTruthy();
  expect(screen.queryByRole("option", { name: /古/ })).toBeNull();
});

test("không thấy gì thì gợi ý; lỗi thì nói lỗi", async () => {
  const { user, unmount } = await openApp("#/home", { search: NOTHING });
  await user.keyboard(ctrlK);
  await user.type(box(), "qqq");
  expect(await screen.findByText(/Không thấy gì khớp/)).toBeTruthy();
  unmount();
  const again = await openApp("#/home", { search: fails("Không đọc được dữ liệu.") });
  await again.user.keyboard(ctrlK);
  await again.user.type(box(), "qqq");
  expect((await screen.findByRole("alert")).textContent).toContain("Không đọc được dữ liệu.");
});
