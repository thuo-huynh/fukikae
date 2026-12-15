import { describe, expect, it } from "vitest";
import { fmtInterval, fmtTime, importPlan, lineAt, isSavedWord, pickFiles, formatBytes } from "./lib";

const lines = [
  { startMs: 1000, endMs: 2000 },
  { startMs: 2500, endMs: 4000 },
  { startMs: 4000, endMs: 6000 },
];

describe("lineAt", () => {
  it("is -1 before the first Line", () => expect(lineAt(lines, 500)).toBe(-1));
  it("finds the Line playing now", () => {
    expect(lineAt(lines, 1000)).toBe(0);
    expect(lineAt(lines, 3999)).toBe(1);
    expect(lineAt(lines, 4000)).toBe(2);
  });
  it("keeps the last Line in a gap until the next starts", () => expect(lineAt(lines, 2200)).toBe(0));
  it("stays on the last Line after the end", () => expect(lineAt(lines, 99_000)).toBe(2));
});

describe("fmtTime", () => {
  it("formats minutes and hours", () => {
    expect(fmtTime(274_000)).toBe("4:34");
    expect(fmtTime(5_000)).toBe("0:05");
    expect(fmtTime(3_725_000)).toBe("1:02:05");
    expect(fmtTime(-10)).toBe("0:00");
  });
});

describe("fmtInterval", () => {
  it("rounds to the unit a learner reads", () => {
    expect(fmtInterval(30_000)).toBe("< 1 phút");
    expect(fmtInterval(60_000)).toBe("1 phút");
    expect(fmtInterval(10 * 60_000)).toBe("10 phút");
    expect(fmtInterval(5 * 3_600_000)).toBe("5 giờ");
    expect(fmtInterval(26 * 3_600_000)).toBe("1 ngày");
    expect(fmtInterval(45 * 86_400_000)).toBe("1,5 tháng");
    expect(fmtInterval(400 * 86_400_000)).toBe("1,1 năm");
  });
});

describe("pickFiles", () => {
  it("keeps videos and subtitles, by extension, any case", () => {
    expect(pickFiles(["C:/a/Ep1.MKV", "C:/a/ep1.ja.srt", "C:/a/notes.txt", "C:/a/ep1.vi.ASS"])).toEqual({
      videos: ["C:/a/Ep1.MKV"],
      subtitles: ["C:/a/ep1.ja.srt", "C:/a/ep1.vi.ASS"],
      pdfs: [],
      ignored: ["C:/a/notes.txt"],
    });
  });
  it("keeps PDFs apart", () => expect(pickFiles(["C:/d/N3.PDF"]).pdfs).toEqual(["C:/d/N3.PDF"]));
});

describe("importPlan", () => {
  it("opens a video with its subtitles", () =>
    expect(importPlan(["a.mp4", "a.ja.srt"], null)).toEqual({ kind: "video", files: ["a.mp4", "a.ja.srt"] }));
  it("opens a PDF on its own", () => expect(importPlan(["b.pdf"], null)).toEqual({ kind: "pdf", path: "b.pdf" }));
  it("adds subtitles alone to the Source being studied", () =>
    expect(importPlan(["a.vi.srt"], 7)).toEqual({ kind: "attach", sourceId: 7, files: ["a.vi.srt"] }));
  it("treats subtitles alone outside a Source as a video import, so the missing video is explained", () =>
    expect(importPlan(["a.vi.srt"], null)).toEqual({ kind: "video", files: ["a.vi.srt"] }));
  it("a video wins over a PDF dropped with it", () => expect(importPlan(["b.pdf", "a.mkv"], null)).toEqual({ kind: "video", files: ["a.mkv"] }));
  it("refuses other files", () => expect(importPlan(["notes.txt"], null)).toEqual({ kind: "none" }));
});

describe("isSavedWord", () => {
  it("matches by dictionary form and reading", () => {
    const saved = new Set(["行く|いく"]);
    expect(isSavedWord(saved, { lemma: "行く", lemmaReading: "いく" })).toBe(true);
    expect(isSavedWord(saved, { lemma: "行く", lemmaReading: "ゆく" })).toBe(false);
  });
});

describe("formatBytes", () => {
  it("uses MB below a gigabyte and a Vietnamese decimal comma above", () => {
    expect(formatBytes(574_041_195)).toBe("574 MB");
    expect(formatBytes(1_250_000_000)).toBe("1,3 GB");
    expect(formatBytes(800_000)).toBe("0,8 MB");
  });
});
