import { expect, test } from "vitest";
import { ENTRIES, LINES } from "./lines";

test("every word one can press has an entry, and every entry is used", () => {
  const pressable = LINES.flatMap((l) => l.words).filter((w) => w.role !== "particle" && !/^[、。]$/.test(w.surface)).map((w) => w.surface);
  expect(pressable.sort()).toEqual(Object.keys(ENTRIES).sort());
});
