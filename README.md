<p align="center">
  <img src="docs/brand/logo-256.png" width="96" alt="Fukikae logo">
</p>

<h1 align="center">Fukikae <sup>吹替</sup></h1>

<p align="center">
  <b>Learn Japanese from the videos you already watch.</b><br>
  Bilingual subtitles with furigana and grammar highlights, one-click lookup, and spaced-repetition review. Offline, on Windows.
</p>

<p align="center">
  <a href="https://github.com/thuo-huynh/fukikae/releases/latest"><b>Download for Windows</b></a> ·
  <a href="README.vi.md">Tiếng Việt</a>
</p>

<p align="center">
  <a href="https://github.com/thuo-huynh/fukikae/actions/workflows/ci.yml"><img src="https://github.com/thuo-huynh/fukikae/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/thuo-huynh/fukikae/releases/latest"><img src="https://img.shields.io/github/v/release/thuo-huynh/fukikae?color=2c4bb0" alt="Latest release"></a>
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-PolyForm%20Noncommercial-23252b" alt="License"></a>
</p>

![Fukikae: a video with its Japanese line, furigana, grammar highlights and a word lookup](docs/images/hero.png)

*Fukikae* (吹替) is Japanese for dubbing. Drop in a video with its Japanese subtitles (and Vietnamese ones if you have them). Fukikae splits it into lines, adds furigana, colours the subject, verb and set phrases like a highlighter in a notebook, and lets you click any word to look it up and save it with the exact line where you met it. Saved words come back as review cards scheduled by FSRS. Nothing leaves your computer.

## Study line by line

Each line plays in sync with the video. Click a line to jump to it, loop it, slow it down, or nudge the subtitle timing by 0.1 s when a file is out of sync. The side panel shows every line in Japanese, Vietnamese or both, and you can search it.

- **Furigana and grammar colours**: blue for the subject, pink for verbs, yellow for set phrases, grey particles, a dotted underline where the app is not sure.
- **Lookup**: dictionary form, reading, romaji, Hán Việt for each kanji, English meanings from JMdict. Type your own Vietnamese meaning and save.
- **Your corrections stick**: fix a reading or a Vietnamese line once and it stays fixed.

## Review what you saved

| | |
|---|---|
| **Review cards**: the front is the sentence where you met the word; play the original clip, then grade it. ![Review](docs/images/review.png) | **Home**: continue where you stopped, see what is due today, manage your library. ![Home](docs/images/home.png) |
| **Dark mode** for evening study. ![Dark mode](docs/images/study-dark.png) | **First run**: one screen, then open your first video. ![First run](docs/images/welcome.png) |

*Screenshots use sample data.*

## Get Fukikae

| Platform | How |
|---|---|
| **Windows 10/11 (x64)** | `Fukikae_x.y.z_x64_en-US.msi` or `Fukikae_x.y.z_x64-setup.exe` from [Releases](https://github.com/thuo-huynh/fukikae/releases/latest). ffmpeg and the dictionary are included. |

> **Windows:** the installer is not signed yet, so SmartScreen may warn about an unknown publisher. Choose **More info → Run anyway**.

Supported files: video `.mp4 .mkv .webm .mov`, subtitles `.srt .ass .ssa .vtt` (UTF-8 or UTF-16). Subtitles inside an `.mkv` are read too. HEVC video is not supported by WebView2 yet.

### What's next

| Milestone | Adds |
|---|---|
| M2 | YouTube links with their captions |
| M3 | Subtitles for videos that have none (Whisper), offline Japanese → Vietnamese translation, Japanese voice (VOICEVOX) |
| M4 | Shadowing with recording, dictation, PDF and pasted text |

## Build from source

Needs Rust, Node 22, ffmpeg on PATH for development, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
npm --prefix ui install
npm --prefix ui run dev        # UI alone in the browser, with sample data
cd app && ../ui/node_modules/.bin/tauri dev   # the desktop app
cargo test --workspace         # Rust tests (media tests need an ffmpeg with libx264)
npm --prefix ui test           # UI tests
```

The first Rust build downloads the UniDic dictionary for Lindera (about 45 MB). Without `dict.sqlite` the app still runs, and lookups show only the reading. To build the dictionary and fetch the Windows ffmpeg exactly as a release does:

```bash
scripts/prepare-release.sh     # app/binaries/ffmpeg*.exe, app/resources/dict.sqlite
cd app && ../ui/node_modules/.bin/tauri build --config tauri.release.conf.json
```

In development, point the app at a dictionary with `FUKIKAE_DICT=/path/to/dict.sqlite`.

### Repository layout

```
app/            Tauri 2 shell: window, file dialogs, drag and drop, commands
ui/             React + TypeScript + Vite UI (ui/src/mock.ts runs it in a browser)
crates/api      Everything the window can ask for: import, study, lookup, save, review, backup
crates/core     Subtitles, language detection, line pairing, tokens, furigana, grammar roles, FSRS
crates/store    SQLite schema and repositories
crates/dict     JMdict + Hán Việt dictionary builder and lookup
crates/media    ffmpeg: probe, remux for WebView2, embedded subtitles
docs/           Spec, decisions (docs/adr), tickets, design, README images
scripts/        prepare-release.sh, screenshots.mjs
```

Vocabulary used in code and docs is in [CONTEXT.md](CONTEXT.md); the full spec is [docs/spec.md](docs/spec.md).

### Update the README images

```bash
npx --prefix ui playwright install chromium   # once
npm --prefix ui run build && node scripts/screenshots.mjs
```

### Release

Set the same version in `Cargo.toml`, `ui/package.json` and `app/tauri.conf.json` (the Release workflow checks they match the tag), write the release notes in `docs/releases/v<version>.md`, merge, and push a matching tag (`git tag v0.1.0 && git push origin v0.1.0`) or create it from the Releases page. The Release workflow builds the Windows installers and publishes them as a GitHub Release.

## Data and credits

- [JMdict](https://www.edrdg.org/jmdict/j_jmdict.html) by the Electronic Dictionary Research and Development Group, CC BY-SA 4.0, via [jmdict-simplified](https://github.com/scriptin/jmdict-simplified).
- Hán Việt readings from the `kVietnamese` field of [Unihan](https://www.unicode.org/charts/unihan.html).
- [UniDic](https://clrd.ninjal.ac.jp/unidic/) through [Lindera](https://github.com/lindera/lindera) for word splitting.
- [FFmpeg](https://ffmpeg.org) (LGPL build from [BtbN/FFmpeg-Builds](https://github.com/BtbN/FFmpeg-Builds)) to read video.
- Fonts: Be Vietnam Pro and BIZ UDPGothic, SIL Open Font License.

## License

Fukikae is **source-available** under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). You may use, change and share it for any noncommercial purpose: personal study, research, hobby projects, nonprofits. Commercial use is not allowed. See [docs/adr/0005](docs/adr/0005-polyform-noncommercial-license.md). The bundled data keeps its own licenses listed above.
