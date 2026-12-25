// Mirrors crates/api/src/dto.rs (serde camelCase).
export type Kind = "localVideo" | "youtube" | "pdf" | "text";
export type Origin = "embedded" | "file" | "youtube" | "whisper" | "machine";
export type Role = "subject" | "verb" | "setPhrase" | "particle";
export type MiniStyle = "strip" | "square" | "wide";
export type Grade = "Again" | "Hard" | "Good" | "Easy";

export interface LibraryItem {
  id: number;
  kind: Kind;
  title: string;
  durationMs: number | null;
  lineCount: number;
  savedCount: number;
  progressIdx: number | null;
  lastStudiedAt: string | null;
  jaOrigin: Origin | null;
  viOrigin: Origin | null;
  /** A picture on disk, once there is one. */
  cover: string | null;
}

export interface Home {
  dueCount: number;
  /** The first few Due Cards. */
  dueWords: { lemma: string; reading: string; example: string | null }[];
  library: LibraryItem[];
  /** The Line to go on with in the first Source of the library. */
  current: Line | null;
}

export interface Ruby { text: string; reading: string | null }

export interface Word {
  surface: string;
  reading: string;
  lemma: string;
  lemmaReading: string;
  role: Role | null;
  uncertain: boolean;
  ruby: Ruby[];
}

export interface Line {
  id: number;
  startMs: number;
  endMs: number;
  ja: string;
  words: Word[];
  vi: { text: string; machine: boolean } | null;
  /** PDF page, from 1. */
  page: number | null;
}

export interface Source {
  id: number;
  title: string;
  kind: Kind;
  mediaPath: string;
  durationMs: number | null;
  offsetMs: number;
  progressLineId: number | null;
  jaOrigin: Origin | null;
  viOrigin: Origin | null;
}

/** Without `hasWords` the app cannot split Lines yet, and their `words` are empty. */
export interface Study { source: Source; lines: Line[]; hasWords: boolean }

/** `glosses` are English; `meanings` are Vietnamese, by machine, and may be empty. */
export interface Sense { pos: string[]; glosses: string[]; meanings: string[] }
export interface Entry { headword: string; reading: string; common: boolean; senses: Sense[] }
export interface HanViet { kanji: string; readings: string[] }

export interface Lookup {
  lemma: string;
  reading: string;
  romaji: string;
  entries: Entry[];
  hanViet: HanViet[];
  saved: { id: number; meaningVi: string } | null;
  hasDictionary: boolean;
}

export interface ExampleRef { lineId: number; ja: string; atMs: number | null; sourceId: number; sourceTitle: string; sourceKind: Kind }

export interface SavedWord { id: number; lemma: string; reading: string; meaningVi: string; dueAt: string; examples: ExampleRef[] }

export interface ReviewCard {
  savedWordId: number;
  lemma: string;
  reading: string;
  romaji: string;
  meaningVi: string;
  example: (ExampleRef & { words: Word[]; vi: Line["vi"] }) | null;
  hanViet: HanViet[];
  entries: Entry[];
  nextDueMs: [number, number, number, number];
}

/** One way one VOICEVOX speaker can speak. */
export interface VoiceStyle { id: number; speaker: string; style: string; default: boolean }

/** What quick find answers: a few of each. */
export interface Found {
  sources: { id: number; title: string; kind: Kind }[];
  lines: { id: number; sourceId: number; sourceTitle: string; ja: string; vi: Line["vi"]; startMs: number | null }[];
  words: { id: number; lemma: string; reading: string; meaningVi: string }[];
}

export interface DataInfo { dataDir: string; version: string }

/** Keys and valid values: crates/api/src/settings.rs. */
export type Settings = Record<
  | "theme" | "theme_night" | "theme_day" | "own_themes" | "accent" | "accent_color"
  | "glow" | "glow_motion" | "glow_lap" | "edge_light" | "radius" | "timeline" | "ui_scale" | "ui_font" | "compact_list" | "sidebar" | "shortcuts"
  | "ja_size" | "ja_font" | "default_furigana" | "default_roles" | "default_view" | "auto_translate"
  | "speed" | "loops" | "pause_on_lookup" | "pause_after_line" | "hide_unheard" | "voice" | "daily_cards" | "autoplay_example"
  | "reminder" | "reminder_time" | "tray" | "autostart" | "mini_on_top" | "mini_style",
  string
>;

export interface Dictation { chunks: { surface: string; reading: string; ok: boolean }[]; correct: number; total: number }

export interface Recording { id: number; path: string }

export type ModelState = "missing" | "partial" | "ready";
/** What the app downloads because it needs it itself (ADR 0015). */
export type PartId = "words" | "dictionary" | "ytdlp" | "pdf" | "ffmpeg";
export interface ModelInfo {
  id: PartId | "speech" | "speech-light" | "translation" | "translation-best" | "voice";
  name: string;
  purpose: string;
  size: number;
  done: number;
  state: ModelState;
  /** The app needs it: it cannot be removed. */
  part: boolean;
  /** Removed or paused by the learner: not downloaded automatically. */
  held: boolean;
}

/** The automatic download of the Parts and Models (ADR 0010, 0015). */
export interface AutoDownload {
  state: "idle" | "downloading" | "waitingNetwork" | "noSpace" | "paused" | "failed";
  id: ModelInfo["id"] | null;
  done: number;
  total: number;
  /** With "noSpace": bytes to free. */
  shortBy: number;
  error: string | null;
}
