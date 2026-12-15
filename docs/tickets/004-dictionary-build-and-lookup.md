# 004 · Dictionary build and lookup

Milestone: M1
Blocked by: 001

## Scope

tools script builds dict.sqlite from jmdict-simplified, KANJIDIC2 and Unihan kVietnamese. dict crate: lookup(lemma, reading) → entries with glosses, POS, Hán Việt per kanji.

## Done when

行く, 静か, 発見 return expected readings, glosses and Hán Việt; build is reproducible from pinned source files.
