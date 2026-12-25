// Sample data so the UI can run in a plain browser (vite dev, screenshots). Never used inside Tauri.
import { parseWords } from "./sample";
import { matches } from "./text";
import type { AutoDownload, DataInfo, Found, Home, LibraryItem, Line, Lookup, ModelInfo, PartId, ReviewCard, SavedWord, Study } from "./types";

const LEMMA: Record<string, [string, string]> = { 行きました: ["行く", "いく"], 行った: ["行く", "いく"], 来る: ["来る", "くる"], 来たい: ["来る", "くる"], あります: ["ある", "ある"], 少なかったです: ["少ない", "すくない"], きれいでした: ["綺麗", "きれい"] };

const words = (notation: string) => parseWords(notation, LEMMA);

const RAW: [number, string, string][] = [
  [261_000, "Hôm nay mình đã đến một ngôi chùa cổ ở Kyoto.", "s:今日[きょう]|p:は|京都[きょうと]|p:の|古[ふる]い|お寺[てら]|p:に|v:行[い]きました|。"],
  [267_000, "Vì đi từ sáng sớm nên rất ít người.", "朝[あさ]|早[はや]く|v:行[い]った|f:ので|、|s:人[ひと]|p:が|少[すく]なかったです|。"],
  [274_000, "Khu vườn rất yên tĩnh và đẹp.", "s:庭[にわ]|p:が|とても|静[しず]か|p:で|、|v:きれいでした|。"],
  [279_000, "Thật ra đây là lần thứ ba mình đến đây.", "実[じつ]は|、|ここ|p:に|v:来[く]る|u:のは|三回目[さんかいめ]|f:なんです|。"],
  [285_000, "Lần nào cũng có điều mới để khám phá.", "毎回[まいかい]|、|新[あたら]しい|s:発見[はっけん]|p:が|v:あります|。"],
  [291_000, "Lần sau mình muốn đến vào mùa thu.", "次[つぎ]|p:は|秋[あき]|p:に|v:来[き]たい|f:と思[おも]っています|。"],
  [298_000, "Nghe nói mùa lá đỏ còn đông người hơn nữa.", "紅葉[こうよう]|p:の|s:季節[きせつ]|p:は|、|もっと|人[ひと]|p:が|多[おお]い|f:そうです|。"],
];

const LINES: Line[] = RAW.map(([start, vi, n], i) => {
  const w = words(n);
  return { id: i + 1, startMs: start, endMs: (RAW[i + 1]?.[0] ?? start + 6000) - 300, ja: w.map((x) => x.surface).join(""), words: w, vi: { text: vi, machine: true }, page: null };
});

/** `?parts=words,ffmpeg`: Parts still downloading. */
const missing = (id: PartId) => (location.search.match(/parts=([\w,]+)/)?.[1] ?? "").split(",").includes(id);
const part = (id: PartId, name: string, purpose: string, size: number): ModelInfo => ({ id, name, purpose, size, done: missing(id) ? Math.round(size * 0.4) : size, state: missing(id) ? "partial" : "ready", part: true, held: false });

const empty = typeof location !== "undefined" && location.search.includes("empty");

const LIB: LibraryItem[] = empty
  ? []
  : [
      { id: 1, kind: "localVideo", title: "京都の古いお寺を歩く", durationMs: 824_000, lineCount: 96, savedCount: 3, progressIdx: 22, lastStudiedAt: new Date().toISOString(), jaOrigin: "file", viOrigin: "machine", cover: "/sample/kyoto.jpg" },
      { id: 3, kind: "youtube", title: "京都の朝さんぽ", durationMs: 600_000, lineCount: 7, savedCount: 0, progressIdx: null, lastStudiedAt: null, jaOrigin: "youtube", viOrigin: "youtube", cover: "/sample/torii.jpg" },
      { id: 4, kind: "text", title: "Bài đọc: 京都のお寺", durationMs: null, lineCount: 7, savedCount: 0, progressIdx: null, lastStudiedAt: null, jaOrigin: "file", viOrigin: null, cover: null },
      { id: 2, kind: "localVideo", title: "Anime tập 03", durationMs: 1_420_000, lineCount: 310, savedCount: 8, progressIdx: 120, lastStudiedAt: "2026-12-12T10:00:00Z", jaOrigin: "embedded", viOrigin: "file", cover: "/sample/train.jpg" },
    ];

let saved: SavedWord[] = empty
  ? []
  : [
      { id: 1, lemma: "発見", reading: "はっけん", meaningVi: "phát hiện", dueAt: "2026-12-14T10:00:00Z", examples: [{ lineId: 5, ja: LINES[4].ja, atMs: 285_000, sourceId: 1, sourceTitle: LIB[0].title, sourceKind: "localVideo" }] },
      { id: 2, lemma: "お寺", reading: "おてら", meaningVi: "chùa", dueAt: "2026-12-14T10:00:00Z", examples: [{ lineId: 1, ja: LINES[0].ja, atMs: 261_000, sourceId: 1, sourceTitle: LIB[0].title, sourceKind: "localVideo" }] },
      { id: 3, lemma: "季節", reading: "きせつ", meaningVi: "", dueAt: new Date(Date.now() + 3 * 86_400_000).toISOString(), examples: [{ lineId: 7, ja: LINES[6].ja, atMs: 298_000, sourceId: 1, sourceTitle: LIB[0].title, sourceKind: "localVideo" }] },
    ];

/** `?words=2000` fills the list, to see how a long one scrolls. */
const many = Number(location.search.match(/words=(\d+)/)?.[1] ?? 0);
if (saved.length) saved = [...saved, ...Array.from({ length: many }, (_, i) => ({ ...saved[i % 3], id: 100 + i, lemma: `${saved[i % 3].lemma}${i}` }))];

const DICT: Record<string, [string, string[], string[], string[]]> = {
  静か: ["shizuka", ["quiet", "calm", "peaceful"], ["tính từ đuôi な"], ["yên tĩnh", "tĩnh lặng"]],
  行く: ["iku", ["to go", "to move (towards)"], ["động từ nhóm 1", "tự động từ"], ["đi", "di chuyển (về phía)"]],
  発見: ["hakken", ["discovery", "detection"], ["danh từ", "danh từ đi với する"], ["sự phát hiện", "sự khám phá"]],
  庭: ["niwa", ["garden", "yard"], ["danh từ"], []],
};
const HV: Record<string, string> = { 静: "TĨNH", 行: "HÀNH", 発: "PHÁT", 見: "KIẾN", 庭: "ĐÌNH", 寺: "TỰ", 季: "QUÝ", 節: "TIẾT" };

function lookup(lemma: string, reading: string): Lookup {
  const d = DICT[lemma];
  const s = saved.find((w) => w.lemma === lemma && w.reading === reading);
  return {
    lemma,
    reading,
    romaji: d?.[0] ?? "",
    entries: d ? [{ headword: lemma, reading, common: true, senses: [{ pos: d[2], glosses: d[1], meanings: d[3] }] }] : [],
    hanViet: [...lemma].filter((c) => HV[c]).map((c) => ({ kanji: c, readings: [HV[c]] })),
    saved: s ? { id: s.id, meaningVi: s.meaningVi } : null,
    hasDictionary: !missing("dictionary"),
  };
}

let reviewed = 0;
/** `?set=theme:light,theme_day:paper` opens the preview with those settings. */
const settings: Record<string, string> = Object.fromEntries((location.search.match(/set=([^&]+)/)?.[1] ?? "").split(",").filter(Boolean).map((kv) => decodeURIComponent(kv).split(/:(.*)/)));

export async function mockInvoke<T>(cmd: string, a: Record<string, unknown> = {}): Promise<T> {
  const r = (x: unknown) => x as T;
  switch (cmd) {
    case "home": {
      const h: Home = { dueCount: Math.max(0, saved.length - reviewed), dueWords: saved.slice(reviewed, reviewed + 3).map((w) => ({ lemma: w.lemma, reading: w.reading, example: w.examples[0]?.ja ?? null })), library: LIB, current: LIB.length ? LINES[4] : null };
      return r(h);
    }
    case "library":
      return r(LIB);
    case "study": {
      const id = a.id as number;
      const item = LIB.find((l) => l.id === id) ?? LIB[0];
      const kind = item?.kind ?? "localVideo";
      const doc = kind === "text" || kind === "pdf";
      const lines = location.search.includes("nolines") ? [] : doc ? LINES.map((l) => ({ ...l, startMs: 0, endMs: 0, vi: null })) : LINES;
      const hasWords = !missing("words");
      const s: Study = {
        source: { id, title: item?.title ?? "京都の古いお寺を歩く", kind, mediaPath: kind === "youtube" ? "M7lc1UVf-VE" : "", durationMs: item?.durationMs ?? null, offsetMs: 0, progressLineId: doc ? null : 3, jaOrigin: item?.jaOrigin ?? "file", viOrigin: item?.viOrigin ?? null },
        lines: hasWords ? lines : lines.map((l) => ({ ...l, words: [] })),
        hasWords,
      };
      return r(s);
    }
    case "add_text":
      return r(4);
    case "add_youtube":
      if (!/youtu\.?be/.test(String(a.link))) throw "Link này không phải video YouTube. Dán link dạng youtube.com/watch?v=… hoặc youtu.be/…";
      return r(3);
    case "lookup":
      return r(lookup(a.lemma as string, a.reading as string));
    case "save_word": {
      const line = LINES.find((l) => l.id === a.lineId)!;
      let w = saved.find((x) => x.lemma === a.lemma && x.reading === a.reading);
      if (!w) {
        w = { id: Date.now(), lemma: a.lemma as string, reading: a.reading as string, meaningVi: a.meaningVi as string, dueAt: new Date().toISOString(), examples: [] };
        saved = [w, ...saved];
      }
      w.examples.unshift({ lineId: line.id, ja: line.ja, atMs: a.atMs as number, sourceId: 1, sourceTitle: LIB[0]?.title ?? "", sourceKind: "localVideo" });
      return r(w.id);
    }
    case "saved_words":
      return r(saved);
    case "set_meaning":
      saved = saved.map((w) => (w.id === a.id ? { ...w, meaningVi: a.meaningVi as string } : w));
      return r(undefined);
    case "unsave":
      saved = saved.filter((w) => w.id !== a.id);
      return r(undefined);
    case "review_queue": {
      const q: ReviewCard[] = saved.slice(reviewed).map((w) => {
        const l = lookup(w.lemma, w.reading);
        const ex = w.examples[0];
        const line = LINES.find((x) => x.id === ex?.lineId);
        return { savedWordId: w.id, lemma: w.lemma, reading: w.reading, romaji: l.romaji, meaningVi: w.meaningVi, example: ex && line ? { ...ex, words: line.words, vi: line.vi } : null, hanViet: l.hanViet, entries: l.entries, nextDueMs: [60_000, 86_400_000, 3 * 86_400_000, 8 * 86_400_000] };
      });
      return r(q);
    }
    case "clip": {
      const l = LINES.find((x) => x.id === a.lineId);
      return r({ sourceId: 1, mediaPath: "", startMs: l?.startMs ?? 0, endMs: l?.endMs ?? 0 });
    }
    case "grade":
      reviewed += 1;
      return r(undefined);
    case "settings":
      return r(Object.entries(settings));
    case "cover_color":
      return r(({ 1: "#E0643C", 2: "#3C5AC8", 3: "#C8321E" } as Record<number, string>)[a.sourceId as number] ?? null);
    case "set_zoom":
      // The app zooms its window; a browser tab can only zoom the page.
      document.documentElement.style.zoom = String((a.percent as number) / 100);
      return r(undefined);
    case "set_setting":
      settings[a.key as string] = a.value as string;
      return r(undefined);
    case "interrupted":
      return r(location.search.includes("crash") ? ["tạo phụ đề, bài 3: nạp mô hình tạo phụ đề (1520 giây âm thanh) (2026-12-16 21:01)"] : []);
    case "data_info": {
      const d: DataInfo = { dataDir: "C:\\Users\\ban\\AppData\\Roaming\\app.fukikae.desktop", version: "0.1.0" };
      return r(d);
    }
    case "recordings":
      return r([]);
    case "model_auto": {
      const state = (location.search.match(/auto=(\w+)/)?.[1] ?? "idle") as AutoDownload["state"];
      const d: AutoDownload = { state, id: state === "downloading" ? (((location.search.match(/parts=(\w+)/)?.[1] as PartId | undefined) ?? "speech")) : null, done: 402_000_000, total: 2_812_000_000, shortBy: 734_000_000, error: state === "failed" ? "Không ghi được mô hình ra ổ đĩa: Access is denied. Kiểm tra dung lượng trống." : null };
      return r(d);
    }
    case "needs_conversion":
      return r(location.search.includes("hevc"));
    case "models":
      return r([
        part("words", "UniDic", "Tách câu thành từ, ghi furigana và tô màu ngữ pháp.", 46359995),
        part("dictionary", "JMdict", "Tra nghĩa từ, không cần mạng.", 11600917),
        part("ytdlp", "yt-dlp", "Lấy phụ đề và âm thanh của video YouTube.", 23676803),
        part("pdf", "PDFium", "Đọc chữ trong file PDF.", 4169186),
        part("ffmpeg", "ffmpeg 8.1 (LGPL)", "Mở và chuyển định dạng video trên máy, làm ảnh bìa.", 81589449),
        { id: "speech", name: "Cohere Transcribe 2 2B (4-bit)", purpose: "Tạo phụ đề tiếng Nhật cho video chưa có phụ đề. Cần khoảng 3 GB RAM trống khi chạy.", size: 1435765295, done: 0, state: "missing", part: false, held: false },
        { id: "speech-light", name: "Cohere Transcribe 2 Nano (int8)", purpose: "Bản nhẹ cho máy yếu: chỉ cần khoảng 1,5 GB RAM trống và nhanh hơn khoảng 4 lần, nhưng nghe sai nhiều hơn. App chỉ dùng nó khi không có bản chính, nên muốn dùng thì xoá bản chính.", size: 451691674, done: 0, state: "missing", part: false, held: false },
        { id: "translation", name: "Hy-MT2 1.8B (Q4_K_M)", purpose: "Dịch máy câu tiếng Nhật sang tiếng Việt khi chưa có bản dịch.", size: 1164272431, done: 312000000, state: "partial", part: false, held: false },
        { id: "translation-best", name: "Hy-MT2 7B (Q4_K_M)", purpose: "Dịch hay nhất, câu văn như người nói. Cần khoảng 6 GB RAM trống và dịch chậm hơn khoảng 6 lần. Có bản này thì app dùng nó thay bản dịch nhẹ.", size: 4655841999, done: 0, state: "missing", part: false, held: false },
        { id: "voice", name: "VOICEVOX CORE 0.16 (四国めたん, ずんだもん…)", purpose: "Đọc to từ và câu cho PDF, văn bản và khi ôn tập.", size: 90108745, done: 90108745, state: "ready", part: false, held: false },
      ]);
    case "dictation": {
      const l = LINES.find((x) => x.id === a.lineId)!;
      const typed = String(a.typed);
      const chunks = l.words.filter((w) => /[\u3040-\u30ff\u3400-\u9fff]/.test(w.surface)).map((w) => ({ surface: w.surface, reading: w.reading, ok: typed.includes(w.reading) || typed.includes(w.surface) }));
      return r({ chunks, correct: chunks.filter((c) => c.ok).length, total: chunks.length });
    }
    case "voices":
      return r([
        { id: 3, speaker: "ずんだもん", style: "ノーマル", default: false },
        { id: 2, speaker: "四国めたん", style: "ノーマル", default: true },
        { id: 0, speaker: "四国めたん", style: "あまあま", default: false },
      ]);
    case "search": {
      const typed = String(a.text);
      const f: Found = {
        sources: LIB.filter((l) => matches(typed, l.title)).slice(0, 6),
        lines: LINES.filter((l) => matches(typed, l.ja, l.vi?.text ?? "")).slice(0, 6).map((l) => ({ id: l.id, sourceId: 1, sourceTitle: LIB[0].title, ja: l.ja, vi: l.vi, startMs: l.startMs })),
        words: saved.filter((w) => matches(typed, w.lemma, w.reading, w.meaningVi)).slice(0, 6),
      };
      return r(f);
    }
    case "speak":
    case "make_captions":
    case "translate_source":
      throw "Bản xem thử trên trình duyệt không chạy mô hình offline. Hãy chạy app Fukikae.";
    case "import_pdf":
    case "import_files":
    case "import_theme":
      throw "Trong bản xem thử trên trình duyệt không mở được file. Hãy chạy app Fukikae.";
    default:
      return r(undefined);
  }
}
