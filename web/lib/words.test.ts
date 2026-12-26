import { expect, test } from "vitest";
import { ago, pieces, refusal, safeNext, statusName } from "./words";

test("after signing in one lands on the board, never on another site", () => {
  for (const ok of ["/gop-y", "/gop-y/12", "/gop-y/moi?loai=bug&ban=0.10.0", "/gop-y?trang=2"]) expect(safeNext(ok)).toBe(ok);
  for (const bad of ["https://evil.test", "//evil.test", "/gop-y.evil.test", "/gop-y\\evil", "/", undefined, "/gop-yx"]) expect(safeNext(bad)).toBe("/gop-y");
});

test("a done Bug report is fixed, a done Request is there", () => {
  expect([statusName("done", "bug"), statusName("done", "request"), statusName("done")]).toEqual(["Đã sửa", "Đã có", "Đã có"]);
});

test("known refusals have words, others do not pass as one", () => {
  expect(refusal("too_many")).toMatch(/ngày mai/);
  expect(refusal("connection reset")).toBeNull();
});

test("web addresses are found without the full stop after them", () => {
  expect(pieces("Xem https://a.test/b?c=1. Hay http://d.test")).toEqual([
    { text: "Xem ", url: false },
    { text: "https://a.test/b?c=1", url: true },
    { text: ". Hay ", url: false },
    { text: "http://d.test", url: true },
  ]);
  expect(pieces("javascript:alert(1)")).toEqual([{ text: "javascript:alert(1)", url: false }]);
});

test("how long ago, then the date in Vietnam", () => {
  const now = Date.parse("2026-12-26T18:00:00Z");
  expect(ago("2026-12-26T17:59:40Z", now)).toBe("vừa xong");
  expect(ago("2026-12-26T16:30:00Z", now)).toBe("1 giờ trước");
  expect(ago("2026-12-23T18:00:00Z", now)).toBe("3 ngày trước");
  expect(ago("2026-12-01T18:00:00Z", now)).toBe("2/12/2026");
});
