// The Line shown wherever a choice needs something to look at, and the short notation the
// browser preview's sample data is written in: `role:kanji[reading]kana`, Words split by `|`.
import type { Role, Word } from "./types";

const ROLE: Record<string, [Role, boolean]> = { s: ["subject", false], v: ["verb", false], f: ["setPhrase", false], u: ["setPhrase", true], p: ["particle", false] };

function ruby(body: string): Word["ruby"] {
  const out: Word["ruby"] = [];
  let rest = body;
  let m: RegExpMatchArray | null;
  while ((m = rest.match(/^(.*?)([\u3400-\u9fff々]+)\[([^\]]+)\]/))) {
    if (m[1]) out.push({ text: m[1], reading: null });
    out.push({ text: m[2], reading: m[3] });
    rest = rest.slice(m[0].length);
  }
  if (rest) out.push({ text: rest, reading: null });
  return out;
}

export function parseWords(notation: string, lemmas: Record<string, [string, string]> = {}): Word[] {
  return notation.split("|").map((raw) => {
    const m = raw.match(/^([svpfu]):(.*)$/);
    const parts = ruby(m ? m[2] : raw);
    const surface = parts.map((r) => r.text).join("");
    const reading = parts.map((r) => r.reading ?? r.text).join("");
    const [lemma, lemmaReading] = lemmas[surface] ?? [surface, reading];
    const [role, uncertain] = m ? ROLE[m[1]] : [null, false];
    return { surface, reading, lemma, lemmaReading, role, uncertain, ruby: parts };
  });
}

/** Has furigana, all three coloured Grammar roles, a particle and an uncertain Word. */
export const SAMPLE = {
  words: parseWords("s:私[わたし]|p:は|古[ふる]い|お寺[てら]|p:に|v:行[い]く|u:つもり|f:なんです|。"),
  vi: "Mình định đi thăm một ngôi chùa cổ.",
};
