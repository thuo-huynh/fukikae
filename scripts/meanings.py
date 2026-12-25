"""Translates the common words of JMdict into Vietnamese with a local llama-server (ADR 0017).

Usage: meanings.py JMDICT_JSON OUT.tsv [--have FILE.tsv] [--minutes M] [--shard I/N] [--words 成る,自然]

With --have, only the senses missing from that file. With --minutes, what fits in that time:
the first sense of every word comes before the second ones, so a part is already useful.

One line a sense: JMdict id, its English glosses, the Vietnamese. The English says which
sense is meant, so the file survives an update of JMdict.
"""
import argparse
import http.client
import json
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

KINDS = [("v", "verb"), ("adj", "adjective"), ("adv", "adverb"), ("int", "interjection"), ("prt", "particle"), ("exp", "expression"), ("n", "noun")]


def kind(pos):
    return next((name for start, name in KINDS if any(p.startswith(start) for p in pos)), "word")


# The Lookup shows three senses. One more, because a sense may not apply to the form looked up.
SENSES = 4


def senses(jmdict, wanted):
    """The senses to translate: the first one of every word, then the second ones..."""
    found = []
    for w in jmdict["words"]:
        forms = [f["text"] for f in w["kanji"] + w["kana"]]
        if wanted and not wanted & set(forms) or not any(f["common"] for f in w["kanji"] + w["kana"]):
            continue
        for n, s in enumerate(w["sense"][:SENSES]):
            glosses = [g["text"] for g in s["gloss"] if g["lang"] == "eng"]
            if glosses:
                found.append((n, (w["id"], forms[0], w["kana"][0]["text"], kind(s["partOfSpeech"]), glosses, s["info"])))
    return [sense for _, sense in sorted(found, key=lambda f: f[0])]


def with_background(word, reading, kind, glosses, info):
    note = f" ({'; '.join(info)})" if info else ""
    return (
        f"*[Background Information]*\nThis is an entry of a Japanese-Vietnamese dictionary. The Japanese {kind} is {word} ({reading}){note}.\n\n"
        "Please translate the following text into Vietnamese, taking the provided background information into consideration. "
        "Note that the translation style must strictly conform to [**short dictionary definitions, separated by semicolons**]. "
        "Only output the translated result without any additional explanation.\n\n"
        f"*[Source Text]*\n{'; '.join(glosses)}"
    )


def alone(word, reading, kind, glosses, info):
    return (
        "Please translate the following text into Vietnamese. Only output the translated result without any additional explanation.\n\n"
        f"{'; '.join(glosses)}"
    )


def ask(url, prompt):
    body = {"messages": [{"role": "user", "content": prompt}], "temperature": 0, "max_tokens": 200}
    req = urllib.request.Request(f"{url}/v1/chat/completions", json.dumps(body).encode(), {"Content-Type": "application/json"})
    for left in (2, 1, 0):
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                return json.load(r)["choices"][0]["message"]["content"]
        except (OSError, http.client.HTTPException):
            if not left:
                raise
            time.sleep(5)


def tidy(text, glosses):
    """One line, each meaning once, or "" when it is not Vietnamese a learner can use."""
    text = " ".join(text.replace("…", "...").replace("；", "; ").split())
    if len(text) > 60 + 4 * len("; ".join(glosses)) or re.search(r"[\u3040-\u30ff\u3400-\u9fff*\[\]|]", text):
        return ""
    if ":" in text and ":" not in "".join(glosses):  # "opera: a kind of play" explains, and invents
        return ""
    # A full stop at the end goes, "..." stays.
    parts = [re.sub(r"(?<!\.)\.$", "", p.strip()) for p in text.split(";")]
    parts = [p for p in parts if p]
    if all(p.lower().startswith("để ") for p in parts):  # "to treat" as a purpose
        parts = [p[3:] for p in parts]
    if not re.search(r"[A-Z]", "".join(glosses)):  # no name in it
        parts = [p[0].lower() + p[1:] for p in parts]
    return "; ".join(dict.fromkeys(parts))


def translate(url, sense):
    """The Vietnamese of one sense. Without the background when the first answer is no use."""
    word, glosses = sense[1:], sense[4]
    return tidy(ask(url, with_background(*word)), glosses) or tidy(ask(url, alone(*word)), glosses)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("jmdict")
    a.add_argument("out")
    a.add_argument("--shard", default="0/1")
    a.add_argument("--words", default="")
    a.add_argument("--url", default="http://127.0.0.1:8080")
    a.add_argument("--have")
    a.add_argument("--minutes", type=float, default=0)
    a.add_argument("--parallel", type=int, default=4)
    a = a.parse_args()
    wanted = set(filter(None, a.words.split(",")))
    i, n = map(int, a.shard.split("/"))
    have = {tuple(l.split("\t")[:2]) for l in open(a.have, encoding="utf-8")} if a.have else set()
    todo = [s for s in senses(json.load(open(a.jmdict, encoding="utf-8")), wanted) if (s[0], "; ".join(s[4])) not in have][i::n]
    started = time.time()
    done = 0

    def work(sense):
        late = a.minutes and time.time() - started > a.minutes * 60
        return None if late else translate(a.url, sense)

    with ThreadPoolExecutor(a.parallel) as pool, open(a.out, "w", encoding="utf-8") as f:
        for n, (sense, vi) in enumerate(zip(todo, pool.map(work, todo)), 1):
            if vi is None:
                print(f"time is up after {n - 1} of {len(todo)} senses, {done} translated", file=sys.stderr)
                break
            if vi:
                f.write(f"{sense[0]}\t{'; '.join(sense[4])}\t{vi}\n")
                done += 1
            if n % 100 == 0 or n == len(todo):
                print(f"{n} of {len(todo)} senses, {done} translated, {time.time() - started:.0f} s", file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
