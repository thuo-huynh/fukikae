"""Translates the common words of JMdict into Vietnamese with a local llama-server (ADR 0017).

Usage: meanings.py JMDICT_JSON OUT.tsv [--shard I/N] [--words 成る,自然] [--url http://127.0.0.1:8080]

One line a sense: JMdict id, its English glosses, the Vietnamese. The English says which
sense is meant, so the file survives an update of JMdict.
"""
import argparse
import json
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

KINDS = [("v", "verb"), ("adj", "adjective"), ("adv", "adverb"), ("int", "interjection"), ("prt", "particle"), ("exp", "expression"), ("n", "noun")]


def kind(pos):
    return next((name for start, name in KINDS if any(p.startswith(start) for p in pos)), "word")


def senses(jmdict, wanted):
    """The senses to translate, in the dictionary's order."""
    for w in jmdict["words"]:
        forms = [f["text"] for f in w["kanji"] + w["kana"]]
        if wanted and not wanted & set(forms) or not any(f["common"] for f in w["kanji"] + w["kana"]):
            continue
        for s in w["sense"]:
            glosses = [g["text"] for g in s["gloss"] if g["lang"] == "eng"]
            if glosses:
                yield w["id"], forms[0], w["kana"][0]["text"], kind(s["partOfSpeech"]), glosses, s["info"]


def by_english(word, reading, kind, glosses, info):
    note = f" ({'; '.join(info)})" if info else ""
    return (
        f"*[Background Information]*\nThis is an entry of a Japanese-Vietnamese dictionary. The Japanese {kind} is {word} ({reading}){note}.\n\n"
        "Please translate the following text into Vietnamese, taking the provided background information into consideration. "
        "Note that the translation style must strictly conform to [**short dictionary definitions, separated by semicolons**]. "
        "Only output the translated result without any additional explanation.\n\n"
        f"*[Source Text]*\n{'; '.join(glosses)}"
    )


def plain(word, reading, kind, glosses, info):
    return (
        "Please translate the following text into Vietnamese. Only output the translated result without any additional explanation.\n\n"
        f"{'; '.join(glosses)}"
    )


def ask(url, prompt):
    body = {"messages": [{"role": "user", "content": prompt}], "temperature": 0, "max_tokens": 200}
    req = urllib.request.Request(f"{url}/v1/chat/completions", json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.load(r)["choices"][0]["message"]["content"]


def tidy(text):
    """One line, each meaning once, or "" when it is not Vietnamese a learner can use."""
    text = " ".join(text.split()).strip(" .\"“”")
    if len(text) > 300 or re.search(r"[\u3040-\u30ff\u3400-\u9fff*\[\]]", text):
        return ""
    parts = [p.strip(" .") for p in text.split(";")]
    return "; ".join(dict.fromkeys(p for p in parts if p))


def main():
    a = argparse.ArgumentParser()
    a.add_argument("jmdict")
    a.add_argument("out")
    a.add_argument("--shard", default="0/1")
    a.add_argument("--words", default="")
    a.add_argument("--url", default="http://127.0.0.1:8080")
    a.add_argument("--compare", action="store_true", help="print the answers of both prompts")
    a.add_argument("--parallel", type=int, default=4)
    a = a.parse_args()
    wanted = set(filter(None, a.words.split(",")))
    i, n = map(int, a.shard.split("/"))
    todo = list(senses(json.load(open(a.jmdict, encoding="utf-8")), wanted))[i::n]
    prompts = [by_english, plain] if a.compare else [by_english]
    started = time.time()
    with ThreadPoolExecutor(a.parallel) as pool:
        answers = [list(pool.map(lambda t: ask(a.url, p(*t[1:])), todo)) for p in prompts]
    print(f"{len(todo)} senses in {time.time() - started:.0f} s for {len(prompts)} prompts", file=sys.stderr)
    if a.compare:
        for t, *got in zip(todo, *answers):
            print("SAMPLE", t[1], "|", "; ".join(t[4]), "|", " | ".join(" ".join(g.split()) for g in got))
    with open(a.out, "w", encoding="utf-8") as f:
        for t, got in zip(todo, answers[0]):
            if vi := tidy(got):
                f.write(f"{t[0]}\t{'; '.join(t[4])}\t{vi}\n")


if __name__ == "__main__":
    main()
