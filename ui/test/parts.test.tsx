// The installer brings only the app; dictionaries, ffmpeg and the rest arrive while it runs (ADR 0015).
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { currentLine, modelsWithout, openApp } from "./app";
import * as fixtures from "./fixtures";

const downloading = (id: string) => ({ state: "downloading", id, done: 40, total: 800, shortBy: 0, error: null });

/** Rust's side of one download: `arrive()` finishes it. */
function part(id: string) {
  let here = false;
  return { models: () => (here ? modelsWithout() : modelsWithout(id)), arrive: () => (here = true) };
}

test("thanh trên cùng nói đang tải phần nào", async () => {
  await openApp("#/home", { model_auto: downloading("words"), models: modelsWithout("words") });
  expect(await screen.findByText(/Đang tải bộ tách từ/)).toBeTruthy();
});

test("mở link YouTube khi yt-dlp chưa tải xong: app báo, tải trước, rồi tự mở", async () => {
  const ytdlp = part("ytdlp");
  const { user, calls, emit } = await openApp("#/home", { models: ytdlp.models, model_auto: downloading("words"), add_youtube: 1 });
  await user.type(screen.getByLabelText("Link YouTube"), "https://youtu.be/M7lc1UVf-VE{Enter}");

  expect(await screen.findByRole("heading", { name: "Chưa tải xong phần lấy phụ đề YouTube" })).toBeTruthy();
  await waitFor(() => expect(calls("model_download")).toEqual([{ id: "ytdlp" }]));
  expect(calls("add_youtube")).toEqual([]);

  ytdlp.arrive();
  await emit("model-done", { id: "ytdlp", error: null });
  await waitFor(() => expect(calls("add_youtube")).toHaveLength(1));
  expect(await currentLine()).toBeTruthy();
});

test("đang tạm dừng tải thì không tự tải; bấm Để sau thì thôi mở", async () => {
  const { user, calls } = await openApp("#/home", { models: modelsWithout("ytdlp"), model_auto: { ...downloading("words"), state: "paused", id: null } });
  await user.type(screen.getByLabelText("Link YouTube"), "https://youtu.be/M7lc1UVf-VE{Enter}");
  await screen.findByRole("heading", { name: /Chưa tải xong/ });
  await user.click(screen.getByRole("button", { name: "Để sau" }));

  await waitFor(() => expect(screen.queryByRole("heading", { name: /Chưa tải xong/ })).toBeNull());
  expect(calls("model_download")).toEqual([]);
  expect(calls("add_youtube")).toEqual([]);
});

test("bài học mở được khi chưa có bộ tách từ, rồi tự có furigana khi tải xong", async () => {
  const words = part("words");
  const plain = { ...fixtures.study({}, fixtures.LINES.map((l) => ({ ...l, words: [] }))), hasWords: false };
  const { emit } = await openApp("#/study/1", { models: words.models, study: () => (words.models()[0].state === "ready" ? fixtures.study() : plain) });
  const stage = await currentLine();
  expect(stage.textContent).toContain("今日は行きました。");
  expect(within(stage).getByText(/Cần bộ tách từ/)).toBeTruthy();

  words.arrive();
  await emit("model-done", { id: "words", error: null });
  expect(await within(await currentLine()).findByRole("button", { name: /今日/ })).toBeTruthy();
  expect(within(await currentLine()).queryByText(/Cần bộ tách từ/)).toBeNull();
});

test("tra từ khi từ điển chưa tải xong thì báo, xong thì nghĩa tự hiện", async () => {
  const dictionary = part("dictionary");
  const { user, emit } = await openApp("#/study/1/13", {
    models: dictionary.models,
    lookup: ({ lemma, reading }: Record<string, string>) => fixtures.lookup(lemma, reading, dictionary.models()[1].state === "ready" ? {} : { entries: [], hanViet: [], hasDictionary: false }),
  });
  await user.click(within(await currentLine()).getByRole("button", { name: /庭/ }));
  expect(await screen.findByText(/Từ điển chưa tải xong/)).toBeTruthy();

  dictionary.arrive();
  await emit("model-done", { id: "dictionary", error: null });
  expect(await screen.findByText(/garden; yard/)).toBeTruthy();
});

test("phần app cần để chạy không có nút Xoá", async () => {
  await openApp("#/settings/models");
  await screen.findByText("Từ điển JMdict và Hán Việt");
  expect(screen.getAllByRole("button", { name: "Xoá" })).toHaveLength(3);
});
