// Answers in the shape Rust sends (crates/api/src/dto.rs).
import type { Home, LibraryItem, Line, Lookup, ReviewCard, Role, SavedWord, Study, Word } from "../src/types";

export const word = (surface: string, reading: string, role: Role | null = null, more: Partial<Word> = {}): Word => ({
  surface,
  reading,
  lemma: surface,
  lemmaReading: reading,
  role,
  uncertain: false,
  ruby: [{ text: surface, reading: reading === surface ? null : reading }],
  ...more,
});

const line = (id: number, startMs: number, words: Word[], vi: string, machine = true): Line => ({
  id,
  startMs,
  endMs: startMs + 5000,
  ja: words.map((w) => w.surface).join(""),
  words,
  vi: { text: vi, machine },
  page: null,
});

export const LINES: Line[] = [
  line(11, 1_000, [word("今日", "きょう", "subject"), word("は", "は", "particle"), word("行きました", "いきました", "verb", { lemma: "行く", lemmaReading: "いく" }), word("。", "。")], "Hôm nay mình đã đi."),
  line(12, 7_000, [word("新しい", "あたらしい"), word("発見", "はっけん", "subject"), word("が", "が", "particle"), word("あります", "あります", "verb", { lemma: "ある", lemmaReading: "ある" }), word("。", "。")], "Có điều mới để khám phá."),
  line(13, 13_000, [word("庭", "にわ", "subject"), word("が", "が", "particle"), word("静か", "しずか"), word("なんです", "なんです", "setPhrase"), word("。", "。")], "Khu vườn rất yên tĩnh.", false),
];

export const item = (more: Partial<LibraryItem> = {}): LibraryItem => ({
  id: 1,
  kind: "localVideo",
  title: "京都の古いお寺",
  durationMs: 20_000,
  lineCount: 3,
  savedCount: 1,
  progressIdx: 1,
  lastStudiedAt: "2026-12-24T10:00:00Z",
  jaOrigin: "file",
  viOrigin: "machine",
  cover: null,
  ...more,
});

export const home = (more: Partial<Home> = {}): Home => ({
  dueCount: 1,
  dueWords: [{ lemma: "発見", reading: "はっけん", example: LINES[1].ja }],
  library: [item()],
  current: LINES[1],
  ...more,
});

export const study = (more: Partial<Study["source"]> = {}, lines: Line[] = LINES): Study => ({
  source: { id: 1, title: "京都の古いお寺", kind: "localVideo", mediaPath: "C:\\video\\kyoto.mp4", durationMs: 20_000, offsetMs: 0, progressLineId: null, jaOrigin: "file", viOrigin: "machine", ...more },
  lines,
  hasWords: true,
});

export const saved = (more: Partial<SavedWord> = {}): SavedWord => ({
  id: 5,
  lemma: "発見",
  reading: "はっけん",
  meaningVi: "phát hiện",
  dueAt: "2026-12-24T10:00:00Z",
  examples: [{ lineId: 12, ja: LINES[1].ja, atMs: 7_000, sourceId: 1, sourceTitle: "京都の古いお寺", sourceKind: "localVideo" }],
  ...more,
});

export const lookup = (lemma: string, reading: string, more: Partial<Lookup> = {}): Lookup => ({
  lemma,
  reading,
  romaji: "niwa",
  entries: [{ headword: lemma, reading, common: true, senses: [{ pos: ["danh từ"], glosses: ["garden", "yard"], meanings: ["khu vườn", "sân"] }] }],
  hanViet: [{ kanji: "庭", readings: ["ĐÌNH"] }],
  saved: null,
  hasDictionary: true,
  ...more,
});

export const card = (more: Partial<ReviewCard> = {}): ReviewCard => ({
  savedWordId: 5,
  lemma: "発見",
  reading: "はっけん",
  romaji: "hakken",
  meaningVi: "phát hiện",
  example: { ...saved().examples[0], words: LINES[1].words, vi: LINES[1].vi },
  hanViet: [{ kanji: "発", readings: ["PHÁT"] }, { kanji: "見", readings: ["KIẾN"] }],
  entries: [{ headword: "発見", reading: "はっけん", common: true, senses: [{ pos: ["danh từ"], glosses: ["discovery"], meanings: ["sự phát hiện"] }] }],
  nextDueMs: [60_000, 86_400_000, 3 * 86_400_000, 8 * 86_400_000],
  ...more,
});
