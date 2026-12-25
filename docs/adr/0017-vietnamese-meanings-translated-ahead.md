# Vietnamese meanings are JMdict translated ahead by machine

The Lookup showed JMdict's English to a learner who reads Vietnamese. The spec said "No invented Vietnamese meanings", so the only Vietnamese was what the learner typed. The learner now wants Vietnamese there.

The common words of JMdict (about 22,700) are translated once, by Hy-MT2 on GitHub's runners (`scripts/meanings.py`, workflow "Vietnamese meanings"). The result, `crates/dict/data/meanings.tsv`, is built into the app like the Hán Việt readings. ADR 0001 still holds: nothing is asked of a service while studying. The meanings are labelled "Dịch máy", the English stays one press away, and a word outside the file shows its English.

## Considered

- JaViDic, written by people: more natural, but it has 77% of the common words and we found no licence that lets a public repository pass it on. The same goes for JDict.
- Translating when a word is pressed: no file, but the translation Model takes more than 1 GB of memory and seconds to start, for every Lookup.
- Vietnamese Wiktionary: free to use, but only about 13,900 Japanese senses.

- A Part of its own (ADR 0015): the installer would stay about 1 MB smaller, but we would have to host the file, and a download that fails would leave the learner with English.

## Which model

191 senses of 30 everyday words on 2026-12-25: the 1.8B made 掛ける (multiply) "làm cho tăng gấp" and 気 (disposition) "thiên nhiên"; the 7B got both right. The word, its reading and its kind are given as background, without which 気 (interest) became "lãi suất".

## Consequences

- Machine translation of a dictionary has mistakes. A learner's own meaning is never filled in for them: they press a meaning to take it, and can change it. Cards show only what the learner chose, and the Lookup's meanings below it.
- About 100 lines the Model got plainly wrong (places, elements, the zodiac) were corrected by hand in the file. In 130 lines read at random, about 6% still had a wrong meaning. Any line can be corrected there; the workflow only adds missing ones.
- The file is a translation of JMdict, so it carries JMdict's CC BY-SA 4.0.
- A meaning is stored beside the English it translates. When JMdict is updated and a sense has changed, the app shows the new English instead of a Vietnamese that no longer fits.
