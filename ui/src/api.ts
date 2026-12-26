// The window talks to Rust only through these calls (spec 3: the UI never touches files or the database).
import { invoke as tauriInvoke, convertFileSrc } from "@tauri-apps/api/core";
import type { AutoDownload, DataInfo, ModelInfo, Dictation, Found, Recording, Grade, Home, LibraryItem, Lookup, MiniStyle, ReviewCard, SavedWord, Settings, Study, VoiceStyle } from "./types";
import { mockInvoke } from "./mock";
import type { InstallerColors } from "./themes";

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  return inTauri ? tauriInvoke<T>(cmd, args) : mockInvoke<T>(cmd, args);
}

export const api = {
  models: () => invoke<ModelInfo[]>("models"),
  modelDownload: (id: string) => invoke<void>("model_download", { id }),
  modelPause: (id: string) => invoke<void>("model_pause", { id }),
  modelRemove: (id: string) => invoke<void>("model_remove", { id }),
  modelAuto: () => invoke<AutoDownload>("model_auto"),
  modelAutoPause: () => invoke<void>("model_auto_pause"),
  modelAutoResume: () => invoke<void>("model_auto_resume"),
  needsConversion: (sourceId: number) => invoke<boolean>("needs_conversion", { sourceId }),
  convertVideo: (sourceId: number) => invoke<void>("convert_video", { sourceId }),
  makeCaptions: (sourceId: number) => invoke<void>("make_captions", { sourceId }),
  /** With `again`, also replaces what a machine translated before; the learner's own text stays. */
  translateSource: (sourceId: number, again: boolean) => invoke<void>("translate_source", { sourceId, again }),
  cancelJob: (kind: string, sourceId: number) => invoke<void>("cancel_job", { kind, sourceId }),
  speak: (text: string) => invoke<{ path: string; credit: string }>("speak", { text }),
  /** Every voice in the downloaded Model. */
  voices: () => invoke<VoiceStyle[]>("voices"),
  search: (text: string) => invoke<Found>("search", { text }),
  home: () => invoke<Home>("home"),
  library: () => invoke<LibraryItem[]>("library"),
  importFiles: (paths: string[]) => invoke<number>("import_files", { paths }),
  importPdf: (path: string) => invoke<number>("import_pdf", { path }),
  addText: (title: string, text: string) => invoke<number>("add_text", { title, text }),
  addYoutube: (link: string) => invoke<number>("add_youtube", { link }),
  attachSubtitles: (sourceId: number, paths: string[]) => invoke<void>("attach_subtitles", { sourceId, paths }),
  dictation: (lineId: number, typed: string) => invoke<Dictation>("dictation", { lineId, typed }),
  saveRecording: (lineId: number, webm: number[]) => invoke<Recording>("save_recording", { lineId, webm }),
  recordings: (lineId: number) => invoke<Recording[]>("recordings", { lineId }),
  deleteSource: (id: number) => invoke<void>("delete_source", { id }),
  study: (id: number) => invoke<Study>("study", { id }),
  clip: (lineId: number) => invoke<{ sourceId: number; mediaPath: string; startMs: number; endMs: number }>("clip", { lineId }),
  setProgress: (sourceId: number, lineId: number) => invoke<void>("set_progress", { sourceId, lineId }),
  setOffset: (sourceId: number, offsetMs: number) => invoke<void>("set_offset", { sourceId, offsetMs }),
  correctReading: (lineId: number, wordIdx: number, reading: string) => invoke<void>("correct_reading", { lineId, wordIdx, reading }),
  setTranslation: (lineId: number, text: string) => invoke<void>("set_translation", { lineId, text }),
  lookup: (lemma: string, reading: string) => invoke<Lookup>("lookup", { lemma, reading }),
  saveWord: (lemma: string, reading: string, meaningVi: string, lineId: number, atMs: number | null) =>
    invoke<number>("save_word", { lemma, reading, meaningVi, lineId, atMs }),
  savedWords: () => invoke<SavedWord[]>("saved_words"),
  setMeaning: (id: number, meaningVi: string) => invoke<void>("set_meaning", { id, meaningVi }),
  unsave: (id: number) => invoke<void>("unsave", { id }),
  reviewQueue: () => invoke<ReviewCard[]>("review_queue"),
  grade: (id: number, grade: Grade) => invoke<void>("grade", { id, grade }),
  settings: async () => Object.fromEntries(await invoke<[string, string][]>("settings")) as Settings,
  setSetting: (key: keyof Settings, value: string) => invoke<void>("set_setting", { key, value }),
  /** What setup.exe wears the next time it is opened. */
  saveInstallerLook: (look: { mode: string; dark: InstallerColors; light: InstallerColors }) => invoke<void>("save_installer_look", { look }),
  /** The colour of the window before the page is drawn, also next time the app opens. */
  paintWindow: (color: string) => invoke<void>("paint_window", { color }),
  /** The size of everything in the window, in percent. */
  setZoom: (percent: number) => invoke<void>("set_zoom", { percent }),
  /** Shrinks the app's own window, or gives it back its size and place. */
  miniWindow: (style: MiniStyle) => invoke<void>("mini_window", { style }),
  fullWindow: () => invoke<void>("full_window"),
  /** The main colour of a Source's picture; null without a picture or without a colour in it. */
  coverColor: (sourceId: number) => invoke<string | null>("cover_color", { sourceId }),
  exportTheme: (id: string, to: string) => invoke<void>("export_theme", { id, to }),
  /** Adds the theme in the file and answers its id. */
  importTheme: (from: string) => invoke<string>("import_theme", { from }),
  /** Makes the tray and the start with Windows match the settings. */
  followWindows: () => invoke<void>("follow_windows"),
  dataInfo: () => invoke<DataInfo>("data_info"),
  openDataDir: () => invoke<void>("open_data_dir"),
  openLogs: () => invoke<void>("open_logs"),
  openFeedback: () => invoke<void>("open_feedback"),
  /** Steps still running when the app last closed: it crashed or was killed. */
  interrupted: async () => (await invoke<string[] | undefined>("interrupted")) ?? [],
  exportBackup: (to: string) => invoke<void>("export_backup", { to }),
  restoreBackup: (from: string) => invoke<void>("restore_backup", { from }),
};

/** URL the <video> element can load for a file on disk. */
export const mediaUrl = (path: string) => (inTauri ? convertFileSrc(path) : path);

/** Errors from Rust arrive as Vietnamese strings (ApiError's Display). */
export const errorText = (e: unknown) => (typeof e === "string" ? e : e instanceof Error ? e.message : "Có lỗi không rõ.");

/** Listens to a Rust event; returns the unlisten function. No-op in the browser preview. */
export function onEvent<T>(name: string, f: (payload: T) => void): () => void {
  if (!inTauri) return () => {};
  let stop: (() => void) | null = null;
  let gone = false;
  import("@tauri-apps/api/event").then(({ listen }) =>
    listen<T>(name, (e) => f(e.payload)).then((u) => {
      if (gone) u();
      else stop = u;
    }),
  );
  return () => {
    gone = true;
    stop?.();
  };
}
