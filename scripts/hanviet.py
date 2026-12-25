#!/usr/bin/env python3
"""Writes crates/dict/data/hanviet.tsv from Unihan_Readings.txt (Unihan.zip on unicode.org).

Usage: scripts/hanviet.py Unihan_Readings.txt > crates/dict/data/hanviet.tsv
"""
import sys

found = {}
with open(sys.argv[1], encoding="utf-8") as f:
    for line in f:
        cols = line.rstrip("\n").split("\t")
        if len(cols) == 3 and cols[1] == "kVietnamese":
            found[chr(int(cols[0].removeprefix("U+"), 16))] = cols[2].upper()
sys.stdout.reconfigure(encoding="utf-8", newline="\n")
for ch in sorted(found):
    print(f"{ch}\t{found[ch]}")
