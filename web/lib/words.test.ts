import { expect, test } from "vitest";
import { ago, pieces, refusal } from "./words";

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
