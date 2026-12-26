<p align="center">
  <img src="docs/brand/logo-256.png" width="96" alt="Torii logo">
</p>

<h1 align="center">Torii <sup>鳥居</sup></h1>

<p align="center">
  <b>Learn Japanese from the videos and texts you already like.</b><br>
  YouTube, local video, PDF or pasted text, with furigana, grammar colours, one-click lookup and spaced-repetition review. On Windows.
</p>

<p align="center">
  <a href="https://github.com/thuo-huynh/torii/releases/latest"><b>Download for Windows</b></a> ·
  <a href="README.vi.md">Tiếng Việt</a>
</p>

<p align="center">
  <a href="https://github.com/thuo-huynh/torii/actions/workflows/ci.yml"><img src="https://github.com/thuo-huynh/torii/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/thuo-huynh/torii/releases/latest"><img src="https://img.shields.io/github/v/release/thuo-huynh/torii?color=FF7A55" alt="Latest release"></a>
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-PolyForm%20Noncommercial-23252b" alt="License"></a>
  <a href="https://buymeacoffee.com/"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?logo=buymeacoffee&logoColor=black" alt="Buy me a coffee"></a>
</p>

![Torii: a video with its Japanese line, furigana, grammar colours and a word lookup beside it](docs/images/hero.jpg)

*Torii* (鳥居) is the gate at the entrance of a Japanese shrine, the one in the icon. Paste a YouTube link, drop in a video with its Japanese subtitles (and Vietnamese ones if you have them), open a PDF or paste a Japanese text. Torii splits it into lines, adds furigana, marks the subject, verb and set phrases in colour, and lets you click any word to look it up and save it with the exact line where you met it. Saved words come back as review cards scheduled by FSRS. Your library and words stay on your computer; only YouTube videos and their captions come from the internet.

## Four kinds of source

- **YouTube link**: the video plays in YouTube's own player inside the app and the lines follow it. Japanese captions are read from YouTube (made by the uploader first, auto-generated otherwise), Vietnamese ones too when the video has them. A video without Japanese captions gets them by itself: Torii fetches only its audio (never the video), a speech model writes the lines on your computer, Hy-MT2 adds the Vietnamese side, and the audio is deleted afterwards. The first time, it asks once to download the two models.
- **Video on your computer** with `.srt .ass .vtt` subtitles, or subtitles inside an `.mkv`.
- **PDF** with horizontal Japanese text: the page shows on the left, its sentences on the right. Vertical (tategaki) and scanned image-only PDFs are not supported yet, and the app says so.
- **Pasted text**: paste any Japanese text, and it opens as sentences in the same reading view.

## Study line by line

Each line plays in sync with the video. Click a line to jump to it, loop it, slow it down, or nudge the subtitle timing by 0.1 s when a file is out of sync. The column on the right shows every line in Japanese, Vietnamese or both, and you can search it.

- **Furigana and grammar colours**: a coloured underline for the subject, the verb and set phrases, each named below the word, and dotted where the app is not sure.
- **Lookup**: dictionary form, reading, romaji, Hán Việt for each kanji, Vietnamese meanings of the common words (JMdict translated by machine, with the English one press away). It opens beside the video, never over it. Press a meaning or type your own, and save.
- **Your corrections stick**: fix a reading or a Vietnamese line once and it stays fixed.
- **Focus mode** leaves only the picture and the current line. **The small window** stays on top of your other windows in one of three shapes.
- **Quick find** (`Ctrl+K`) searches your sources, lines and saved words together, without Vietnamese accents and in romaji too.

## Practise speaking and listening

- **Shadowing**: hear the line, press `S` and say it along; your recording plays back next to the original, and the last three takes per line are kept.
- **Dictation (Luyện nghe)**: the Japanese is hidden; type what you hear in kana or kanji and see which parts you got right.
- PDF and pasted text have no recording, so both modes read the line with the offline voice.

## What the app fetches by itself

The installer is small because it brings only the app. The first time it starts, it downloads the rest in the background, once; after that everything except YouTube runs on your computer with no internet. There is nothing else to install. First come the parts the app itself needs (about 170 MB): the UniDic and JMdict dictionaries, yt-dlp, PDFium and ffmpeg. If you open something whose part is still on its way, the app says so and carries on when it arrives. Then come the offline models (about 2.7 GB). **Settings → Từ điển và mô hình** lists everything and lets you remove a model. Every file is checked against a pinned sha256 and downloads resume where they stopped.

| Model | What it adds | Size |
|---|---|---|
| Cohere Transcribe 2 2B (4-bit) | Japanese subtitles for a video that has none; you can study the first lines while the rest is still being written. Needs about 3 GB of free memory | about 1.4 GB |
| Cohere Transcribe 2 Nano (int8), optional | The same for a weak computer: faster and lighter, with more mistakes. Not fetched automatically: download it in Settings | about 450 MB |
| Hy-MT2 1.8B (Q4) | Machine translation for lines with no Vietnamese, a whole sentence at a time, labelled *Dịch máy*; your own edits always win | about 1.2 GB |
| Hy-MT2 7B (Q4), optional | The most natural translation, for a computer with about 6 GB of free memory. Not fetched automatically: download it in Settings | about 4.7 GB |
| VOICEVOX CORE 0.16 | Japanese voice for words, PDF and text lines and review cards, credited by the voice's name, such as *VOICEVOX:四国めたん* | about 90 MB |

## Review what you saved

| | |
|---|---|
| **Review cards**: the front is the sentence where you met the word; play the original clip, then grade it. ![Review](docs/images/review.jpg) | **Saved words**: search them, fix a meaning, go back to any line where you met one. ![Saved words](docs/images/words.jpg) |

You choose how many cards a day. If you turn it on, Torii waits in the tray and reminds you once a day when cards are due.

## Make it yours

| | |
|---|---|
| **Home**: continue at the line where you stopped. ![Home](docs/images/home.jpg) | **Themes**: 13 of them, dark and light, your own accent or the video's, and an editor to make one, with a contrast check. ![Themes](docs/images/themes.jpg) |

![The study screen in the light theme Pastel](docs/images/study-light.jpg)

Fonts, corners, text sizes and every shortcut can be changed too, and each choice is saved the moment you make it.

*Screenshots use sample data.*

## Get Torii

| Platform | How |
|---|---|
| **Windows 10/11 (x64)** | `Torii_x.y.z_x64_en-US.msi` or `Torii_x.y.z_x64-setup.exe` from [Releases](https://github.com/thuo-huynh/torii/releases/latest), or `Torii_x.y.z_x64-portable.zip` to run without installing. The app downloads its dictionaries, ffmpeg, yt-dlp and PDFium by itself on first start. |

> **Windows:** the installer is not signed yet, so SmartScreen may warn about an unknown publisher. Choose **More info → Run anyway**.

Supported files: video `.mp4 .mkv .webm .mov`, subtitles `.srt .ass .ssa .vtt` (UTF-8 or UTF-16), `.pdf`. Subtitles inside an `.mkv` are read too. HEVC and other formats the window cannot play are converted to H.264 by themselves when you open them; long videos take a while the first time. YouTube links: `youtube.com/watch?v=…`, `youtu.be/…`, `/shorts/…`, `/live/…`.

### What's next

| Milestone | Adds |
|---|---|
| Later | Vertical PDF, web pages, GPU speed-up for subtitles |

## Build from source

Needs Rust, Node 22, ffmpeg (and yt-dlp, for YouTube) on PATH for development, pdfium for the PDF tests (set `TORII_PDFIUM` to the folder holding `libpdfium.so` / `pdfium.dll`, from [pdfium-binaries](https://github.com/bblanchon/pdfium-binaries)), and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
npm --prefix ui install
npm --prefix ui run dev        # UI alone in the browser, with sample data
cd app && ../ui/node_modules/.bin/tauri dev   # the desktop app
scripts/fetch-unidic.sh        # once: the UniDic dictionary for the tests (46 MB)
cargo test --workspace         # Rust tests (media tests need an ffmpeg with libx264)
npm --prefix ui test           # UI tests
```

The app downloads its dictionaries by itself, in development too. To build the installers as a release does:

```bash
scripts/prepare-release.sh     # app/resources: the Visual C++ runtime
cd app && ../ui/node_modules/.bin/tauri build --config tauri.release.conf.json
```

### Repository layout

```
app/            Tauri 2 shell: window, file dialogs, drag and drop, commands
ui/             React + TypeScript + Vite UI (ui/src/mock.ts runs it in a browser)
crates/api      Everything the window can ask for: import, study, lookup, save, review, backup
crates/core     Subtitles, language detection, line pairing, tokens, furigana, grammar roles, FSRS
crates/store    SQLite schema and repositories
crates/dict     JMdict + Hán Việt dictionary builder and lookup
crates/media    ffmpeg: probe, remux for WebView2, embedded subtitles
crates/doc      PDF text through pdfium, vertical and image-only detection
crates/youtube  YouTube link parsing, captions and audio through yt-dlp, built-in fallback (kept in one place)
docs/           Spec, decisions (docs/adr), tickets, design, README images
scripts/        prepare-release.sh, fetch-unidic.sh, screenshots.mjs
```

Vocabulary used in code and docs is in [CONTEXT.md](CONTEXT.md); the full spec is [docs/spec.md](docs/spec.md).

### Update the README images

```bash
npx --prefix ui playwright install chromium   # once
npm --prefix ui run build && node scripts/screenshots.mjs
```

### Release

Raise the version in `Cargo.toml`, `ui/package.json` and `app/tauri.conf.json` to the same number, write the notes in `docs/releases/v<version>.md`, and merge into `main`. The [Release workflow](.github/workflows/release.yml) then runs the tests, builds the Windows installers, creates the tag and publishes the GitHub Release. Merging without a new version publishes nothing.

If a step fails, nothing is published: use **Re-run failed jobs** in the Actions tab, or merge a fix and the same version is tried again. To build a published version again, run the workflow by hand with its tag.

## Data and credits

- [JMdict](https://www.edrdg.org/jmdict/j_jmdict.html) by the Electronic Dictionary Research and Development Group, CC BY-SA 4.0, via [jmdict-simplified](https://github.com/scriptin/jmdict-simplified).
- Hán Việt readings from the `kVietnamese` field of [Unihan](https://www.unicode.org/charts/unihan.html).
- [UniDic](https://clrd.ninjal.ac.jp/unidic/) through [Lindera](https://github.com/lindera/lindera) for word splitting.
- [FFmpeg](https://ffmpeg.org) (LGPL build from [BtbN/FFmpeg-Builds](https://github.com/BtbN/FFmpeg-Builds)) to read video.
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) (Unlicense) to read YouTube captions and fetch audio; the app keeps its copy up to date.
- [PDFium](https://pdfium.googlesource.com/pdfium/) (BSD-3-Clause / Apache-2.0, build from [bblanchon/pdfium-binaries](https://github.com/bblanchon/pdfium-binaries)) to read PDF text.
- YouTube videos play in YouTube's embedded player under YouTube's terms; Torii never downloads the video. For a video without Japanese captions it fetches the audio only, to write the subtitles, and deletes it afterwards. This goes against YouTube's terms; use it for personal study only.
- Fonts: Bricolage Grotesque, Be Vietnam Pro, JetBrains Mono, BIZ UDPGothic and BIZ UDPMincho, SIL Open Font License.
- The look borrows ideas from [Kumo](https://github.com/thuo-huynh/kumo), a music player by the same author.

## License

Torii is **source-available** under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). You may use, change and share it for any noncommercial purpose: personal study, research, hobby projects, nonprofits. Commercial use is not allowed. See [docs/adr/0005](docs/adr/0005-polyform-noncommercial-license.md). The bundled data keeps its own licenses listed above.
