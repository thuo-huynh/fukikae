import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";
import { fails, openApp } from "./app";
import { card, saved } from "./fixtures";
import { media } from "./media";
import cards from "../src/cards.css?raw";
import shell from "../src/shell.css?raw";
import study from "../src/study.css?raw";

beforeEach(() => media.reset());

const flip = async () => screen.findByRole("button", { name: /Hiện đáp án/ });
const said = { path: "C:\\cache\\a.wav", credit: "VOICEVOX:四国めたん" };
const noExample = () => [card({ example: null })];
const voiceless = [{ id: "voice", name: "voice", purpose: "", size: 100, done: 0, state: "missing", held: false }];

test("mặt trước không lộ nghĩa, mặt sau có nghĩa của mình, Hán Việt, từ điển và cả câu", async () => {
  const { user } = await openApp("#/review");
  await flip();
  for (const hidden of ["phát hiện", "PHÁT KIẾN", "sự phát hiện"]) expect(screen.queryByText(hidden)).toBeNull();
  await user.keyboard(" ");
  const back = within(screen.getByRole("region", { name: "Đáp án" }));
  for (const text of ["phát hiện", "PHÁT KIẾN", "sự phát hiện"]) expect(back.getByText(text)).toBeTruthy();
  expect(back.queryByText("discovery")).toBeNull();
  await user.click(back.getByRole("button", { name: "Xem tiếng Anh" }));
  expect(back.getByText("discovery")).toBeTruthy();
  expect(back.getByText(/Có điều mới để khám phá/)).toBeTruthy();
  expect(back.getByRole("link", { name: /Mở lại ở 0:07/ }).getAttribute("href")).toBe("#/study/1/12");
});

test("nút chấm ghi lần ôn tiếp theo; chấm bằng nút hoặc phím", async () => {
  const { user, calls } = await openApp("#/review", { review_queue: () => [card(), card({ savedWordId: 6 })] });
  await flip();
  await user.keyboard("1");
  expect(calls("grade")).toEqual([]);
  await user.keyboard(" ");
  const grades = within(screen.getByRole("group", { name: /Bạn nhớ/ }));
  expect(grades.getAllByRole("button").map((b) => b.textContent)).toEqual(["Lại1 phút1", "Khó1 ngày2", "Được3 ngày3", "Dễ8 ngày4"]);
  await user.click(grades.getByRole("button", { name: /Dễ/ }));
  await flip();
  await user.keyboard(" 1");
  await waitFor(() => expect(calls("grade")).toEqual([{ id: 5, grade: "Easy" }, { id: 6, grade: "Again" }]));
  expect(await screen.findByText("Xong 2 thẻ hôm nay")).toBeTruthy();
  expect(screen.getByText(/1 thẻ sẽ quay lại sớm hơn/)).toBeTruthy();
});

test("lật thẻ thì câu gốc tự phát", async () => {
  const { user } = await openApp("#/review");
  await flip();
  expect(media.played).toEqual([]);
  await user.keyboard(" ");
  await waitFor(() => expect(media.played).toHaveLength(1));
  expect(decodeURIComponent(media.played[0])).toContain("kyoto.mp4");
});

test("tắt tự phát thì chỉ phát khi bấm Nghe câu gốc", async () => {
  const { user } = await openApp("#/review", { settings: [["autoplay_example", "off"]] });
  await flip();
  await user.keyboard(" ");
  expect(media.played).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Nghe câu gốc" }));
  await waitFor(() => expect(media.played).toHaveLength(1));
});

test("không có âm gốc thì giọng đọc nói thay và hiện tên giọng", async () => {
  const { user, calls } = await openApp("#/review", { review_queue: noExample, speak: said });
  await flip();
  await user.keyboard(" ");
  expect(await screen.findByText(/VOICEVOX:四国めたん/)).toBeTruthy();
  expect(calls("speak")).toEqual([{ text: "はっけん" }]);
});

test("video gốc hỏng thì lật thẻ vẫn có giọng đọc", async () => {
  const { user, calls } = await openApp("#/review", { clip: fails("Không tìm thấy video."), speak: said });
  await flip();
  await user.keyboard(" ");
  await waitFor(() => expect(calls("speak")).toEqual([{ text: card().example!.ja }]));
});

test("chưa tải giọng đọc thì lật thẻ im lặng, bấm nghe mới mời tải", async () => {
  const { user, calls } = await openApp("#/review", { review_queue: noExample, models: voiceless, speak: fails("Chưa tải giọng đọc.") });
  await flip();
  await user.keyboard(" ");
  await screen.findByRole("region", { name: "Đáp án" });
  expect(calls("speak")).toEqual([]);
  expect(screen.queryByText(/giọng đọc VOICEVOX/)).toBeNull();
  await user.click(screen.getByRole("button", { name: "Nghe từ" }));
  expect(await screen.findByText(/giọng đọc VOICEVOX/)).toBeTruthy();
});

test("sau khi lật, bấm một từ trong câu thì tra được", async () => {
  const { user, calls } = await openApp("#/review");
  await flip();
  await user.keyboard(" ");
  await user.click(within(screen.getByRole("region", { name: "Mặt trước" })).getByRole("button", { name: /新しい/ }));
  expect(await screen.findByText("khu vườn")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Lưu từ" }));
  expect(calls("save_word")).toEqual([{ lemma: "新しい", reading: "あたらしい", meaningVi: "", lineId: 12, atMs: 7_000 }]);
});

test("chưa lưu từ nào thì chỉ cách bắt đầu", async () => {
  await openApp("#/review", { review_queue: [], saved_words: [] });
  expect(await screen.findByText("Chưa có từ nào để ôn")).toBeTruthy();
});

test("không có thẻ đến hạn thì nói bao lâu nữa có; đủ số thẻ hôm nay thì nói đã đủ", async () => {
  const { unmount } = await openApp("#/review", { review_queue: [], saved_words: () => [saved({ dueAt: new Date(Date.now() + 2 * 86_400_000 + 1000).toISOString() })] });
  expect(await screen.findByText("Thẻ gần nhất đến hạn sau 2 ngày.")).toBeTruthy();
  unmount();
  await openApp("#/review", { review_queue: [] });
  expect(await screen.findByText("Đã ôn đủ số thẻ của hôm nay")).toBeTruthy();
});

test("chọn giọng trong Cài đặt: danh sách theo Model, nghe thử có tên giọng", async () => {
  const voices = [{ id: 3, speaker: "ずんだもん", style: "ノーマル", default: false }, { id: 2, speaker: "四国めたん", style: "ノーマル", default: true }];
  const { user, calls } = await openApp("#/settings/learning", { voices, speak: { ...said, credit: "VOICEVOX:ずんだもん" }, settings: [["voice", "99"]] });
  const pick = (await screen.findByRole("combobox", { name: "Giọng" })) as HTMLSelectElement;
  expect(pick.selectedOptions[0].textContent).toBe("四国めたん (ノーマル)");
  await user.selectOptions(pick, "ずんだもん (ノーマル)");
  expect(calls("set_setting")).toEqual([{ key: "voice", value: "3" }]);
  await user.click(screen.getByRole("button", { name: "Nghe thử" }));
  expect(await screen.findByText("Giọng đọc VOICEVOX:ずんだもん")).toBeTruthy();
});

test("chưa tải Model giọng đọc thì Cài đặt dẫn sang chỗ tải", async () => {
  await openApp("#/settings/learning", { models: voiceless });
  expect((await screen.findByRole("link", { name: "Mở Từ điển và mô hình" })).getAttribute("href")).toBe("#/settings/models");
});

test("số thẻ mỗi ngày và tự phát chỉnh được", async () => {
  const { user, calls } = await openApp("#/settings/learning", { models: voiceless });
  expect((screen.getByRole("slider", { name: "Số thẻ tối đa mỗi ngày" }) as HTMLInputElement).value).toBe("200");
  await user.click(screen.getByRole("switch", { name: "Tự phát câu gốc khi lật thẻ" }));
  expect(calls("set_setting")).toEqual([{ key: "autoplay_example", value: "off" }]);
});

test("trình phát YouTube nằm trong ô của nó, không phủ kín màn Ôn tập", async () => {
  // The player fills its nearest positioned ancestor, so that must be the small box on the card.
  const style = document.createElement("style");
  style.textContent = [shell, study, cards].join("\n");
  document.head.append(style);
  try {
    const example = { ...card().example!, sourceKind: "youtube" as const };
    await openApp("#/review", { review_queue: () => [card({ example })] });
    await flip();
    const frame = await waitFor(() => {
      const el = document.querySelector<HTMLElement>(".yt-frame");
      expect(el).toBeTruthy();
      return el!;
    });
    expect(getComputedStyle(frame).position).toBe("absolute");
    let box = frame.parentElement!;
    while (box.parentElement && ["", "static"].includes(getComputedStyle(box).position)) box = box.parentElement;
    expect(box.className).toBe("yt-clip");
  } finally {
    style.remove();
  }
});
