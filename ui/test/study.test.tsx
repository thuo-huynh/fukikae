import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { currentLine, openApp } from "./app";
import * as fixtures from "./fixtures";
import { video } from "./media";

const list = () => screen.getByRole("list", { name: "Các câu" });
const mode = (name: string) => screen.getByRole("tab", { name });
const says = async (text: string) => expect((await currentLine()).textContent).toContain(text);
/** The video plays on to this moment. */
const playTo = async (seconds: number) => {
  video().currentTime = seconds;
  await act(async () => void (await new Promise((r) => setTimeout(r, 60))));
};
const noVi = fixtures.LINES.map((l) => ({ ...l, vi: null }));

test("đổi Study mode không mất vị trí", async () => {
  const { user } = await openApp("#/study/1/12");
  await says("Có điều mới");
  for (const name of ["Lặp câu", "Shadowing", "Luyện nghe", "Xem"]) await user.click(mode(name));
  expect(mode("Xem").getAttribute("aria-selected")).toBe("true");
  await says("Có điều mới");
  expect(screen.getByText(/Câu 2 \/ 3/)).toBeTruthy();
});

test("Lặp câu phát lại đủ số lần rồi mới sang câu sau", async () => {
  const { user } = await openApp("#/study/1/11");
  await user.click(mode("Lặp câu"));
  await user.click(screen.getByRole("button", { name: "Bớt một lần" }));
  expect(screen.getByText("2 lần")).toBeTruthy();
  await act(async () => void video().play());
  await playTo(6.1);
  expect(video().currentTime).toBe(1);
  await playTo(6.1);
  expect(video().currentTime).toBe(6.1);
  await playTo(7.5);
  await says("Có điều mới");
});

test("Luyện nghe giấu câu cho tới khi chấm, rồi chỉ ra phần sai", async () => {
  const { user, calls } = await openApp("#/study/1/13", {
    dictation: { chunks: [{ surface: "庭", reading: "にわ", ok: true }, { surface: "静か", reading: "しずか", ok: false }], correct: 1, total: 2 },
  });
  await user.click(mode("Luyện nghe"));
  const line = await currentLine();
  expect(line.textContent).not.toContain("Khu vườn");
  expect(line.textContent).not.toContain("庭");
  await user.type(screen.getByRole("textbox", { name: /nghe được/ }), "niwa ga");
  await user.click(screen.getByRole("button", { name: "Chấm câu này" }));
  expect(calls("dictation")).toEqual([{ lineId: 13, typed: "niwa ga" }]);
  expect(await screen.findByText(/1\s*\/\s*2/)).toBeTruthy();
  await says("Khu vườn rất yên tĩnh.");
});

test("Shadowing: nghe câu gốc và nghe lại bản ghi", async () => {
  const { user } = await openApp("#/study/1/12", { recordings: [{ id: 1, path: "C:\\rec\\1.webm" }, { id: 2, path: "C:\\rec\\2.webm" }] });
  await user.click(mode("Shadowing"));
  await user.click(screen.getByRole("button", { name: "Nghe câu gốc" }));
  expect(video().paused).toBe(false);
  expect(video().currentTime).toBe(7);
  expect(await screen.findByRole("button", { name: "Nghe bản ghi mới nhất" })).toHaveProperty("disabled", false);
  expect(screen.getByRole("button", { name: "Nghe bản ghi trước 1" })).toBeTruthy();
});

test("từ có Grammar role mang nhãn chữ; từ chưa chắc được nói rõ", async () => {
  const lines = [{ ...fixtures.LINES[0], words: [fixtures.word("今日", "きょう", "subject"), fixtures.word("は", "は", "particle"), fixtures.word("行く", "いく", "verb", { uncertain: true })] }];
  const { user } = await openApp("#/study/1", { study: () => fixtures.study({}, lines) });
  const line = within(await currentLine());
  expect(line.getByText("chủ ngữ")).toBeTruthy();
  expect(line.getByText("trợ từ")).toBeTruthy();
  expect(line.getByText("động từ?")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Ngữ pháp" }));
  expect(line.queryByText("chủ ngữ")).toBeNull();
});

test("câu dịch máy luôn có nhãn, câu có bản dịch thật thì không", async () => {
  const { user } = await openApp("#/study/1/12");
  expect(within(await currentLine()).getByText("Dịch máy")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Câu sau" }));
  expect(within(await currentLine()).queryByText("Dịch máy")).toBeNull();
});

test("sửa bản dịch", async () => {
  const { user, calls } = await openApp("#/study/1/12");
  await user.click(within(await currentLine()).getByRole("button", { name: "Sửa bản dịch" }));
  const box = screen.getByRole("textbox", { name: "Bản dịch của bạn" });
  await user.clear(box);
  await user.type(box, "Có phát hiện mới.{Enter}");
  expect(calls("set_translation")).toEqual([{ lineId: 12, text: "Có phát hiện mới." }]);
  await says("Có phát hiện mới.");
  expect(within(await currentLine()).queryByText("Dịch máy")).toBeNull();
});

test("chỉnh Offset và tốc độ", async () => {
  const { user, calls } = await openApp("#/study/1/12");
  await currentLine();
  await user.click(screen.getByRole("button", { name: "Phụ đề muộn hơn 0,1 giây" }));
  expect(calls("set_offset")).toEqual([{ sourceId: 1, offsetMs: 100 }]);
  expect(screen.getByText("+0,1 s")).toBeTruthy();
  await user.selectOptions(screen.getByRole("combobox", { name: "Tốc độ" }), "0,75×");
  expect(video().playbackRate).toBe(0.75);
});

test("tua bằng bàn phím và bằng chuột trên thanh thời gian", async () => {
  await openApp("#/study/1/11");
  await currentLine();
  const bar = screen.getByRole("slider", { name: "Thời điểm trong video" });
  fireEvent.keyDown(bar, { key: "ArrowRight" });
  expect(video().currentTime).toBe(6);
  expect(bar.getAttribute("aria-valuetext")).toBe("0:06");
  bar.getBoundingClientRect = () => ({ left: 0, width: 200, top: 0, height: 20, right: 200, bottom: 20, x: 0, y: 0, toJSON: () => {} });
  fireEvent.pointerDown(bar, { clientX: 140, button: 0 });
  expect(video().currentTime).toBe(14);
  await says("Khu vườn rất yên tĩnh.");
});

test("tạo phụ đề và dịch: thấy tiến độ và huỷ được", async () => {
  const { user, calls, emit } = await openApp("#/study/1");
  await currentLine();
  await emit("job-progress", { kind: "translate", phase: "translate", sourceId: 1, done: 40, total: 100 });
  expect(await screen.findByText(/40 \/ 100 câu/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Dừng dịch máy" }));
  expect(calls("cancel_job")).toEqual([{ kind: "translate", sourceId: 1 }]);
});

const missing = (id: string) => [{ id, name: id, purpose: "", size: 574_000_000, done: 0, state: "missing", held: false }];

test("Source chưa có phụ đề và chưa có Model: nói cần gì, tải được ngay", async () => {
  const { user, calls } = await openApp("#/study/1", { study: () => fixtures.study({ jaOrigin: null }, []), models: () => missing("speech") });
  expect(await screen.findByRole("heading", { name: /chưa có phụ đề tiếng Nhật/ })).toBeTruthy();
  expect(await screen.findByText(/574 MB/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Chọn file phụ đề" })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Tải về và chạy" }));
  expect(calls("model_download")).toEqual([{ id: "speech" }]);
});

test("PDF và văn bản có bố cục đọc, không có trình phát", async () => {
  await openApp("#/study/1", { study: () => fixtures.study({ kind: "text", mediaPath: "", durationMs: null }) });
  await currentLine();
  expect(document.querySelector("video")).toBeNull();
  expect(screen.queryByRole("slider")).toBeNull();
  expect(screen.getByRole("article", { name: "Văn bản gốc" }).textContent).toContain("新しい発見があります。");
  expect(mode("Đọc")).toBeTruthy();
});

// ---------- Lookup in the right column (#13) ----------

const open = async (user: Awaited<ReturnType<typeof openApp>>["user"], name: RegExp) => {
  const word = within(await currentLine()).getByRole("button", { name });
  await user.click(word);
  return word;
};
const lookup = () => screen.findByRole("region", { name: /^Tra từ/ });

test("Lookup thay chỗ danh sách, rồi trả lại đúng chỗ cuộn và đúng từ đã bấm", async () => {
  const { user } = await openApp("#/study/1/13");
  await currentLine();
  list().scrollTop = 120;
  const word = await open(user, /庭/);
  const panel = await lookup();
  expect(screen.queryByRole("list", { name: "Các câu" })).toBeNull();
  expect(document.activeElement).toBe(panel);
  for (const text of ["にわ", "niwa", "ĐÌNH", "danh từ", "khu vườn", "sân", "Dịch máy"]) expect(await within(panel).findByText(text)).toBeTruthy();
  expect(within(panel).getByRole("button", { name: "Nghe từ này" })).toBeTruthy();

  await user.keyboard("{Escape}");
  expect(list().scrollTop).toBe(120);
  expect(document.activeElement).toBe(word);

  await open(user, /庭/);
  await user.click(await screen.findByRole("button", { name: "Quay lại danh sách" }));
  expect(list()).toBeTruthy();
});

test("bấm từ khác thì đổi nội dung tại chỗ", async () => {
  const { user } = await openApp("#/study/1/13");
  await open(user, /庭/);
  expect((await lookup()).getAttribute("aria-label")).toBe("Tra từ 庭");
  await open(user, /静か/);
  expect((await lookup()).getAttribute("aria-label")).toBe("Tra từ 静か");
  expect(document.activeElement).toBe(await lookup());
});

test("từ đã lưu: sửa nghĩa, bỏ lưu rồi hoàn tác", async () => {
  const { user, calls } = await openApp("#/study/1/12", { lookup: ({ lemma, reading }: Record<string, string>) => fixtures.lookup(lemma, reading, { saved: { id: 5, meaningVi: "phát hiện" } }) });
  await open(user, /発見/);
  const box = await screen.findByDisplayValue("phát hiện");
  await user.clear(box);
  await user.type(box, "khám phá");
  await user.click(screen.getByRole("button", { name: "Lưu nghĩa mới" }));
  expect(calls("set_meaning")).toEqual([{ id: 5, meaningVi: "khám phá" }]);

  await user.click(screen.getByRole("button", { name: "Bỏ lưu" }));
  await user.click(await screen.findByRole("button", { name: "Hoàn tác" }));
  await user.click(screen.getByRole("tab", { name: /Từ đã lưu/ }));
  expect(screen.getByText("発見", { selector: "b" })).toBeTruthy();
  expect(calls("unsave")).toEqual([]);
});

test("sửa cách đọc của từ trong câu này", async () => {
  const { user, calls } = await openApp("#/study/1/13");
  await open(user, /庭/);
  await user.click(await screen.findByRole("button", { name: "Sửa cách đọc" }));
  const box = screen.getByRole("textbox", { name: /Cách đọc của/ });
  await user.clear(box);
  await user.type(box, "てい{Enter}");
  expect(calls("correct_reading")).toEqual([{ lineId: 13, wordIdx: 0, reading: "てい" }]);
});

test("bấm nghĩa tiếng Việt thì nó vào ô nghĩa, tiếng Anh ẩn tới khi cần", async () => {
  const { user, calls } = await openApp("#/study/1/13");
  await open(user, /庭/);
  const box = await screen.findByRole("textbox", { name: "Nghĩa của bạn" });
  const pick = await screen.findByRole("button", { name: "khu vườn" });
  expect(box).toHaveProperty("value", "");
  await user.click(pick);
  await user.click(screen.getByRole("button", { name: "sân" }));
  await user.click(pick);
  expect(box).toHaveProperty("value", "khu vườn; sân");

  expect(screen.queryByText("garden; yard")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Xem tiếng Anh" }));
  expect(screen.getByText("garden; yard")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Lưu từ" }));
  expect(calls("save_word")[0]).toMatchObject({ lemma: "庭", meaningVi: "khu vườn; sân" });
});

test("từ chưa có nghĩa tiếng Việt thì hiện tiếng Anh và nói rõ", async () => {
  const entries = [{ headword: "庭", reading: "にわ", common: false, senses: [{ pos: ["danh từ"], glosses: ["garden"], meanings: [] }] }];
  const { user } = await openApp("#/study/1/13", { lookup: ({ lemma, reading }: Record<string, string>) => fixtures.lookup(lemma, reading, { entries }) });
  await open(user, /庭/);
  expect(await screen.findByText("garden")).toBeTruthy();
  expect(screen.getByText("Từ này chưa có nghĩa tiếng Việt.")).toBeTruthy();
  expect(screen.queryByText("Dịch máy", { selector: ".lookup *" })).toBeNull();
});

test("từ không có trong từ điển vẫn lưu được", async () => {
  const { user } = await openApp("#/study/1/13", { lookup: ({ lemma, reading }: Record<string, string>) => fixtures.lookup(lemma, reading, { entries: [], hanViet: [] }) });
  await open(user, /庭/);
  expect(await screen.findByText(/Không có trong từ điển/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Lưu từ" })).toHaveProperty("disabled", false);
});

// ---------- the learner's defaults (#14, #15) ----------

test("kiểu phụ đề mặc định áp dụng khi mở bài, đổi trong bài không đổi mặc định", async () => {
  const { user, calls } = await openApp("#/study/1", { settings: [["default_view", "jp"], ["default_furigana", "off"]] });
  await currentLine();
  expect(screen.getByRole("radio", { name: "Gốc" }).getAttribute("aria-checked")).toBe("true");
  expect(list().textContent).not.toContain("Khu vườn");
  expect(screen.getByRole("button", { name: "Furigana" }).getAttribute("aria-pressed")).toBe("false");
  await user.click(screen.getByRole("radio", { name: "Bản dịch" }));
  expect(list().textContent).toContain("Khu vườn");
  expect(list().textContent).not.toContain("庭");
  expect(calls("set_setting")).toEqual([]);
});

test("Source chưa có bản Việt được tự dịch; tắt tự dịch thì chỉ dịch khi bấm", async () => {
  const auto = await openApp("#/study/1", { study: () => fixtures.study({}, noVi) });
  await waitFor(() => expect(auto.calls("translate_source")).toEqual([{ sourceId: 1, again: false }]));
  auto.unmount();

  const off = await openApp("#/study/1", { study: () => fixtures.study({}, noVi), settings: [["auto_translate", "off"]] });
  await currentLine();
  const button = await screen.findByRole("button", { name: "Dịch máy 3 câu" });
  expect(off.calls("translate_source")).toEqual([]);
  await off.user.click(button);
  expect(off.calls("translate_source")).toEqual([{ sourceId: 1, again: false }]);
});

test("bản máy dịch trước đây dịch lại được bằng một nút, không khi mô hình chưa tải", async () => {
  const ready = await openApp("#/study/1");
  await ready.user.click(await screen.findByRole("button", { name: "Dịch lại" }));
  expect(ready.calls("translate_source")).toEqual([{ sourceId: 1, again: true }]);
  ready.unmount();

  await openApp("#/study/1", { models: () => missing("translation") });
  await currentLine();
  expect(screen.queryByRole("button", { name: "Dịch lại" })).toBeNull();
});

test("có bản tạo phụ đề nhẹ thì không cần bản mặc định", async () => {
  const light = { ...missing("speech")[0], id: "speech-light", state: "ready" };
  await openApp("#/study/1", { study: () => fixtures.study({ jaOrigin: null }, []), models: () => [...missing("speech"), light] });
  await waitFor(() => expect(screen.queryByText(/mô hình tạo phụ đề/)).toBeNull());
  expect(await screen.findByRole("button", { name: /Tạo phụ đề|Dừng/ })).toBeTruthy();
});

test("có bản dịch hay nhất thì không cần bản nhẹ", async () => {
  const best = { ...missing("translation")[0], id: "translation-best", state: "ready" };
  const { calls } = await openApp("#/study/1", { study: () => fixtures.study({}, noVi), models: () => [...missing("translation"), best] });
  await waitFor(() => expect(calls("translate_source")).toEqual([{ sourceId: 1, again: false }]));
});

test("mở bài theo tốc độ và số lần lặp đã đặt; đổi trong bài chỉ cho bài đó", async () => {
  const { user, calls } = await openApp("#/study/1", { settings: [["speed", "85"], ["loops", "7"]] });
  await currentLine();
  expect(video().playbackRate).toBe(0.85);
  await user.click(mode("Lặp câu"));
  expect(screen.getByText("7 lần")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Thêm một lần" }));
  await user.selectOptions(screen.getByRole("combobox", { name: "Tốc độ" }), "1,25×");
  expect(calls("set_setting")).toEqual([]);
});

test("mở Lookup thì dừng, đóng thì phát tiếp nếu trước đó đang phát", async () => {
  const { user } = await openApp("#/study/1/13");
  await currentLine();
  await act(async () => void video().play());
  await open(user, /庭/);
  expect(video().paused).toBe(true);
  await open(user, /静か/);
  await user.keyboard("{Escape}");
  expect(video().paused).toBe(false);

  await act(async () => video().pause());
  await open(user, /庭/);
  await user.keyboard("{Escape}");
  expect(video().paused).toBe(true);
});

test("tắt tự dừng thì mở Lookup video vẫn chạy", async () => {
  const { user } = await openApp("#/study/1/13", { settings: [["pause_on_lookup", "off"]] });
  await currentLine();
  await act(async () => void video().play());
  await open(user, /庭/);
  expect(video().paused).toBe(false);
});

test("Shadowing dừng ở cuối câu và chờ; phát tiếp thì sang câu sau", async () => {
  const { user } = await openApp("#/study/1/11");
  await user.click(mode("Shadowing"));
  await act(async () => void video().play());
  await playTo(6.1);
  expect(video().paused).toBe(true);
  await user.keyboard(" ");
  await says("Có điều mới");
  expect(video().paused).toBe(false);
});

test("tắt dừng sau mỗi câu thì Shadowing phát liền", async () => {
  const { user } = await openApp("#/study/1/11", { settings: [["pause_after_line", "off"]] });
  await user.click(mode("Shadowing"));
  await act(async () => void video().play());
  await playTo(7.2);
  expect(video().paused).toBe(false);
  await says("Có điều mới");
});

test("Luyện nghe che các câu chưa tới, bấm vào thì hiện", async () => {
  const { user } = await openApp("#/study/1/11");
  await user.click(mode("Luyện nghe"));
  expect(list().textContent).not.toContain("Khu vườn");
  await user.click(within(list()).getAllByRole("listitem")[2]);
  expect(list().textContent).toContain("Khu vườn");
});

test("tắt che thì danh sách hiện đủ", async () => {
  const { user } = await openApp("#/study/1/11", { settings: [["hide_unheard", "off"]] });
  await user.click(mode("Luyện nghe"));
  expect(list().textContent).toContain("Khu vườn");
});

test("khi danh sách Tốc độ đang mở, phím bấm chỉ dùng cho danh sách", async () => {
  await openApp("#/study/1/12");
  const line = (await currentLine()).textContent;
  const option = screen.getByRole("option", { name: "1,25×" });
  let reached = 0;
  const count = () => reached++;
  window.addEventListener("keydown", count);
  fireEvent.keyDown(option, { key: "d", code: "KeyD" });
  fireEvent.keyDown(option, { key: "Escape" });
  window.removeEventListener("keydown", count);
  expect(reached).toBe(0);
  expect((await currentLine()).textContent).toBe(line);
});
