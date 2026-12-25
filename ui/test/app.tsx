// Opens the whole app at one address with Rust simulated. The only fake is the Tauri bridge that
// src/api.ts calls, so tests read like a learner using the window and never name a component.
import { act, render, screen } from "@testing-library/react";
import { emit as tauriEmit } from "@tauri-apps/api/event";
import { mockIPC } from "@tauri-apps/api/mocks";
import userEvent from "@testing-library/user-event";
import { App } from "../src/App";
import * as fixtures from "./fixtures";

type Args = Record<string, any>;
type Answer = unknown | ((args: Args) => unknown);
export interface Call {
  cmd: string;
  args: Args;
}

const PARTS = ["words", "dictionary", "ytdlp", "pdf", "ffmpeg"];
/** What Rust lists when `missing` is not downloaded yet. */
export const modelsWithout = (...missing: string[]) =>
  [...PARTS, "speech", "translation", "voice"].map((id) => ({ id, name: id, purpose: "", size: 100, done: missing.includes(id) ? 40 : 100, state: missing.includes(id) ? "partial" : "ready", part: PARTS.includes(id), held: false }));

/** What Rust says on a PC that is set up, with one Source studied halfway. */
const usual: Record<string, Answer> = {
  settings: [],
  interrupted: [],
  data_info: { dataDir: "C:\\data", version: "0.0.0" },
  models: modelsWithout(),
  model_auto: { state: "idle", id: null, done: 0, total: 0, shortBy: 0, error: null },
  home: () => fixtures.home(),
  library: () => [fixtures.item()],
  study: () => fixtures.study(),
  saved_words: () => [fixtures.saved()],
  review_queue: () => [fixtures.card()],
  lookup: ({ lemma, reading }: Args) => fixtures.lookup(lemma, reading),
  clip: ({ lineId }: Args) => ({ sourceId: 1, mediaPath: "C:\\video\\kyoto.mp4", startMs: lineId * 1000, endMs: lineId * 1000 + 2000 }),
  needs_conversion: false,
  recordings: [],
};
/** Commands that answer nothing. */
const silent = /^(set_|save_|correct_|delete_|unsave|grade|model_|cancel_|attach_|open_|translate_|make_|convert_|export_|restore_|paint_|plugin:|mini_window|full_window|follow_windows)/;

/**
 * `answers` maps a command to its answer, or to a function of its arguments. Throw a string
 * (or use `fails`) for the error Rust would send.
 */
export async function openApp(address: string, answers: Record<string, Answer> = {}) {
  const calls: Call[] = [];
  mockIPC(
    (cmd, args) => {
      calls.push({ cmd, args: (args ?? {}) as Args });
      const answer = cmd in answers ? answers[cmd] : usual[cmd];
      if (answer === undefined && !silent.test(cmd)) throw `Test chưa có câu trả lời cho lệnh ${cmd}`;
      return typeof answer === "function" ? answer(args ?? {}) : answer;
    },
    { shouldMockEvents: true },
  );
  location.hash = address;
  const view = render(<App />);
  await act(async () => {});
  return {
    ...view,
    user: userEvent.setup(),
    /** Arguments of every call of one command so far. */
    calls: (cmd: string) => calls.filter((c) => c.cmd === cmd).map((c) => c.args),
    /** An event sent by Rust. */
    emit: (name: string, payload: unknown) => act(async () => void (await tauriEmit(name, payload))),
    goTo: (hash: string) =>
      act(async () => {
        location.hash = hash;
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }),
  };
}

export const fails = (message: string) => () => {
  throw message;
};

/** The big Line the learner is on. */
export const currentLine = () => screen.findByRole("region", { name: "Câu đang phát" });
