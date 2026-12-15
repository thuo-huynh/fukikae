# Fukikae (吹替)

Offline Windows desktop app for learning Japanese from video and documents. See `docs/spec.md`, `CONTEXT.md` and `docs/tickets/`.

## Status

Rust crates for milestone 1 are in place and tested:

| Crate | What it does |
|---|---|
| `crates/core` | Subtitle parsing (SRT, VTT, ASS), language detection, VI↔JA pairing, word analysis (furigana, dictionary form, Grammar roles), FSRS scheduling |
| `crates/store` | SQLite schema and repositories: Sources, Tracks, Lines, Learner translations, Reading corrections, Saved words, Examples, Cards, reviews |
| `crates/dict` | Builds `dict.sqlite` from JMdict + Unihan; lookup and Hán Việt |
| `crates/media` | ffmpeg/ffprobe: probe, make playable for WebView2, extract embedded subtitles |

Not started yet: Tauri app shell and React UI (tickets 007–011).

## Build and test

```sh
cargo test --workspace
```

The first build downloads the UniDic dictionary for `lindera` (about 45 MB). `crates/media` tests need `ffmpeg` and `ffprobe` on PATH.

Build the real dictionary:

```sh
cargo run -p fukikae-dict --bin build-dict -- jmdict-eng-<version>.json Unihan_Readings.txt dict.sqlite
```

`jmdict-eng-*.json` comes from the jmdict-simplified releases, `Unihan_Readings.txt` from Unihan.zip at unicode.org.
