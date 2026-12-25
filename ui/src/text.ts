// Comparing what the learner types with names and meanings: accents, case and kana do not matter.

export const plain = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    // Katakana to hiragana.
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/đ/g, "d")
    .normalize("NFD")
    // Vietnamese tone and vowel marks; not the dakuten of kana, which make other letters.
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC");

/** Every word typed appears somewhere in `where`. */
export function matches(query: string, ...where: string[]): boolean {
  const text = plain(where.join("\n"));
  return plain(query).split(/\s+/).every((w) => text.includes(w));
}
