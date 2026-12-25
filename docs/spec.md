# Fukikae (吹替) implementation spec

Status: ready to implement, 2026-12-15. Vocabulary follows [CONTEXT.md](../CONTEXT.md). Decisions with trade-offs are in [docs/adr](adr/). Visual design: [DESIGN.md](DESIGN.md) and the [design canvas](https://claude.ai/artifact/QNpHsTgAYJHmNXKES4xsUX), whose spec is [issue 1](https://github.com/thuo-huynh/fukikae/issues/1).

## 1. Product in one paragraph

A Windows desktop app for one Vietnamese learner. They bring a Source (local video with subtitles, YouTube link, PDF, pasted text). The app shows it Line by Line: Japanese with furigana and Grammar role highlights, Vietnamese underneath. Clicking a word opens a Lookup; saving it creates a Saved word (by dictionary form) with an Example and a Card scheduled by FSRS. Study modes: Watch, Loop, Shadowing, Dictation. Everything runs offline (ADR 0001).

## 2. Milestones

Each milestone ends in an app the learner can use daily.

| # | Delivers | Done when |
|---|---|---|
| M1 | Local video + subtitle files, bilingual Lines, furigana, Grammar roles, Lookup, Saved words, Cards and review, Library, Settings (theme, data folder), .msi | The learner opens an .mkv with a JP .srt and a VI .srt, studies it, saves words, and reviews them the next day |
| M2 | YouTube Sources (embedded player, captions through the unofficial endpoint, file fallback) | A YouTube link with JP captions plays with synced Lines; one without captions shows the "drop a subtitle file" state |
| M3 | Whisper captions for local video, opus-mt Machine translation, Model manager, VOICEVOX voice | A local video with no subtitles becomes studyable while captions are still being generated; VI Lines appear labelled "Dịch máy" |
| M4 | Shadowing, Dictation, PDF (horizontal text), pasted text, Loop mode polish | All four Study modes and both document Source kinds work end to end |

v2 (not planned here): pronunciation scoring, reverse Cards, vertical PDF, Vietnamese dubbing, web pages, macOS/Linux, auto-update.

## 3. Architecture

```
fukikae/
  crates/
    core/      pure domain: subtitles, alignment, tokens, grammar roles, furigana, scheduling, dictation, language detection
    store/     SQLite schema, migrations, repositories (rusqlite)
    media/     ffmpeg sidecar: probe, remux, extract audio, extract embedded subtitles
    models/    model manager (download, verify, remove), speech, translation, voice
    youtube/   captions adapter (one module, expected to break; ADR 0002)
    dict/      JMdict + Hán Việt lookup over a prebuilt SQLite file
  app/         Tauri 2 shell: commands, events, file dialogs, asset protocol
  ui/          React + TypeScript + Vite
  scripts/     release and test helpers
```

Rules:
- `core` has no I/O. Everything testable without a window.
- The UI never touches files or the database. It calls Tauri commands and listens to events (job progress, new Lines appended).
- Long work (remux, captions, translation, downloads) runs as a Job with progress events and cancellation.

### Libraries (pin exact versions at scaffold time)

| Need | Choice | Notes |
|---|---|---|
| Shell | Tauri 2 | WebView2 on Windows |
| Tokenizer | `lindera` with UniDic | Gives surface, lemma, reading, POS. Reading converted katakana → hiragana |
| Dictionary | JMdict (jmdict-simplified JSON) + KANJIDIC2 + Unihan `kVietnamese` | A Part (ADR 0015): the app downloads the JSON and builds `jmdict.sqlite` from it; the Hán Việt readings are inside the app. CC BY-SA 4.0 attribution in Settings |
| Scheduling | `fsrs` crate | Desired retention 0.9 |
| Kana/romaji | `wana_kana` | Dictation input normalisation |
| Database | `rusqlite` (bundled) + `rusqlite_migration` | One file in the data folder |
| Media | ffmpeg (LGPL shared build), a Part the app downloads (ADR 0015) | About 80 MB |
| Speech | Cohere Transcribe 2 2B (4-bit ONNX) and Silero VAD through `ort`, onnxruntime downloaded with the Model (about 1.4 GB, ADR 0016). Nano (450 MB) is optional, for weak computers, and used when the 2B is absent | Local video, and YouTube videos without Japanese captions (audio only, ADR 0007, 0008) |
| Translation | Hy-MT2 1.8B (GGUF Q4), or 7B when the learner downloads it, in a local `llama-server` process | ADR 0014. NLLB and TranslateGemma 4B dropped: stiffer or less reliable |
| Voice | VOICEVOX CORE 0.16 C API, loaded at run time | ADR 0007. Original audio first, VOICEVOX second. Credit "VOICEVOX:<voice>" |
| PDF | `pdfium-render` | Horizontal text only in v1 |
| UI | React, TypeScript, Vite, plain CSS on the theme's variables | Fonts self-hosted: Bricolage Grotesque, Be Vietnam Pro, JetBrains Mono, BIZ UDPGothic, BIZ UDPMincho |

## 4. Data model (SQLite)

```
source(id, kind[local_video|youtube|pdf|text], title, origin_uri, media_path, duration_ms,
       offset_ms default 0, progress_line_id, created_at, last_studied_at)
track(id, source_id, lang[ja|vi], origin[embedded|file|youtube|whisper|machine], status[ready|running|failed])
line(id, track_id, idx, start_ms, end_ms, text)                    -- documents use idx, times null
line_pair(ja_line_id, vi_line_id)                                  -- alignment result
learner_translation(ja_line_id, text, updated_at)                  -- always wins over machine
reading_correction(ja_line_id, token_idx, reading)
saved_word(id, lemma, reading, meaning_vi, created_at)            -- unique(lemma, reading)
example(id, saved_word_id, ja_line_id, at_ms, created_at)
card(saved_word_id PK, fsrs_state json, due_at, last_review_at)
review_log(id, saved_word_id, grade[1..4], reviewed_at, elapsed_ms)
recording(id, ja_line_id, path, created_at)                        -- keep newest 3 per line
model(id, kind, version, path, bytes, sha256, status)
setting(key, value)
```

Tokens are not stored. They are recomputed from `line.text` (fast), then Reading corrections are applied.

## 5. Behaviour by area

### 5.1 Bringing in a Source
- Drop or pick files. Video extensions: .mp4, .mkv, .webm, .mov. Subtitle extensions: .srt, .ass, .ssa, .vtt.
- Probe with ffmpeg. If the container or codecs are not playable in WebView2, remux to .mp4 with stream copy into the cache. If audio is not AAC/MP3/Opus, transcode audio only to AAC.
- Extract embedded subtitle streams as Tracks.
- Language of each subtitle file or stream: count kana/kanji vs Latin with Vietnamese diacritics. Japanese wins above 30% CJK characters.
- ASS: drop override tags `{...}`, `\N` becomes a line break, skip comment and karaoke-only events.
- Pair VI Lines to JA Lines by the largest time overlap. A JA Line with no overlap gets no VI Line.

### 5.2 Study screen
- Picture and current Line on the left, one column on the right (Lines, Lookup, words saved here), controls and timeline below. Every shortcut can be changed in Settings.
- Focus mode hides the right column. The small window is the main window shrunk and kept on top (ADR 0013).
- Playback pauses when the window hides in the tray.
- Offset control: ±0.1 s steps, stored on the Source, applied to all Lines.
- Current Line follows playback time. Clicking a Line seeks to it.
- Grammar roles come from rules over UniDic POS (section 5.3). An uncertain match shows a dotted underline.
- Clicking a reading lets the learner type a Reading correction for that word in that Line.

### 5.3 Grammar role rules (v1)
- Subject: noun phrase directly followed by は or が.
- Verb: 動詞 plus the following 助動詞/auxiliary chain (行きました is one verb span).
- Set phrase: matches from a curated list (ので, のに, と思う, そうです, なんです, ことができる, てみる, ...), stored as data in `core`.
- Particle: 助詞 not consumed above, shown in grey.
- Uncertain: a set-phrase match that is also a valid literal reading (のは), or a subject guess in a sentence with two candidates.

### 5.4 Lookup and saving
- A Lookup opens in the right column of the Study screen, never over the picture or the Line; the learner can choose whether it pauses the video.
- Lookup by lemma + reading in the dictionary; show reading, romaji, Hán Việt per kanji, part of speech in Vietnamese, and the Vietnamese meanings (ADR 0017), labelled "Dịch máy". "Xem tiếng Anh" shows the JMdict glosses. A word without Vietnamese meanings shows its English and says so.
- "Nghĩa của bạn" is never filled by itself. The learner types a meaning, or presses a Vietnamese meaning to put it there and changes it as they like. Empty is allowed.
- Save: upsert `saved_word` by (lemma, reading), add an `example`, create a `card` if none. Learner can edit the lemma before saving (ADR 0003).
- The "Từ đã lưu" screen lists every Saved word with its Examples: search, filter, edit the meaning, unsave (removes Card and Examples; an undo toast instead of a question).
- Quick find (Ctrl+K) searches Sources, Lines and Saved words together, with or without Vietnamese accents, and in kana or romaji.

### 5.5 Review
- Front: the most recent Example Line, word highlighted, button to play the original clip. Back: word with furigana, the learner's meaning, Hán Việt, POS, "open at mm:ss in <Source>".
- Grades Again/Hard/Good/Easy map to FSRS 1–4. Desired retention 0.9. New cards unlimited; reviews per day are capped, oldest due first. The cap is 200 until the learner changes it.
- The learner can ask to be reminded once a day at a chosen time, if Cards are Due. Only while the app runs, in its window or in the tray (ADR 0013).

### 5.6 Translation and Learner translations
- Machine translation also fills the VI side of PDF and pasted-text Sources.
- VI Track priority: learner file or embedded VI > YouTube VI captions > Machine translation.
- It starts by itself for a Source without a Vietnamese Track, unless the learner turned that off; then the Study screen offers it.
- Machine translation runs sentence by sentence in a Job and appends as it goes: Lines cut from one sentence are translated together and the Vietnamese is put back Line by Line. "Dịch lại" replaces earlier machine Lines. Every machine Line shows "Dịch máy".
- Editing a VI Line writes `learner_translation`; it wins on every render and survives re-translation.

### 5.7 Captions for local video without subtitles (M3)
- Extract 16 kHz mono audio with ffmpeg, find where someone speaks, write that down (language ja), break it into Lines at sentences and phrases (`core::lines`), append them as they finish so the learner can start on finished Lines.
- If the speech Model is missing, show the "download about 1.4 GB or use my .srt" state.

### 5.8 YouTube (M2)
- Parse video id from watch, youtu.be, shorts URLs. Invalid link → inline error under the input.
- Captions through the `youtube` adapter (ADR 0002): prefer manual JA, then auto-generated JA; VI if present.
- Player: YouTube IFrame API. WebView2 under Tauri's custom scheme can trigger embed error 153 (missing referrer). First ticket of M2 is a spike: serve the player page from a localhost origin (tauri-plugin-localhost) or set an explicit referrer policy; pick whichever works.
- No captions → "drop a subtitle file" state. No downloading.
- Offline → player paused banner; Lines, Lookup and saving still work.

### 5.8a Voice (M3)
- Lines of local video play their original clip; YouTube Lines play through the embedded player (needs the network).
- Words in Lookup, and Lines of PDF/text Sources, are read by VOICEVOX once the voice Model is installed. Default voice 四国めたん (normal); the voice can be changed in Settings. The credit line "VOICEVOX:<voice>" shows wherever a voice plays.
- Review "play the original clip": local video clip; YouTube via a small embedded player; otherwise VOICEVOX reads the sentence; with no voice installed the button says so.

### 5.9 Shadowing (M4)
- Video pauses after each Line. S starts/stops recording (getUserMedia in WebView2; handle denied permission with the Windows privacy settings message).
- Save as .webm under the data folder; keep the newest 3 per Line. Show both waveforms; "Nghe gốc" plays the Line clip, "Nghe lại mình" plays the latest recording. No scoring.
- PDF and text Sources: the Line is read by VOICEVOX instead of an original clip; without the voice Model the mode explains it needs one.

### 5.10 Dictation (M4)
- JA text hidden. The learner types kana, romaji or kanji.
- Normalise both sides to hiragana readings: romaji via `wana_kana`, kanji via the tokenizer's readings (with Reading corrections). Strip punctuation and spaces.
- Diff by token chunks; mark each chunk right or wrong, in words as well as colour, plus "Đúng x/y cụm".
- The learner hears the Line first: original clip for video/YouTube, VOICEVOX for PDF/text.

### 5.11 PDF and pasted text (M4)
- Extract text with pdfium; split into Lines on 。！？ and blank lines. Detect vertical layout from glyph positions and show "PDF chữ dọc chưa hỗ trợ". Image-only PDF → "không có chữ" state.
- Pasted text becomes a `text` Source with the same reading view.
- Reading view: original page left, VI right, selected Line analysed in the side panel.

### 5.12 Models and Settings
- Model manager: list, download with resume and sha256 check, pause, remove (with confirm). Downloads from Hugging Face and GitHub releases over HTTPS; every file has a pinned size and sha256 (ADR 0007).
- Models: Cohere Transcribe 2 2B, or the optional Nano (speech), Hy-MT2 (translation), VOICEVOX (voice). The Visual C++ runtime ships with the app; the Models are downloaded.
- The app downloads every Part, then every Model by itself, starting at first launch: UniDic, JMdict, yt-dlp, PDFium, ffmpeg (ADR 0015), then voice, speech, translation (ADR 0010). A feature whose Part is missing says so in place and goes on when it arrives. A slim bar above every screen shows progress with a pause button and never blocks studying. A dropped connection resumes by itself. With less free space than the download plus 700 MB, nothing is fetched and the bar says how much to free.
- A Model the learner removed or paused is held: it is not fetched again until asked for. Where a feature needs a missing Model, the download is offered in place, the voice included.
- Settings are six tabs: look, subtitles, learning and review, dictionary and Models, shortcuts, data. A choice applies and is saved the moment it changes. Names, defaults and allowed values are one table in `crates/api/src/settings.rs`; a damaged value falls back to the default.
- Themes: 13 built in, the learner's own, one for dark and one for light when following Windows, an accent of their own or from the video (ADR 0012). A theme can be saved to a file and opened from one.
- Tray, open with Windows and the reminder are off until turned on.
- Export: zip of the SQLite file and recordings. Import replaces after confirm.

### 5.13 Empty, waiting and error states
Every state says what happened and what to do next, with the button for it. Every Job shows progress and can be cancelled or sent to the background.

## 6. Testing
- `core`: unit tests for SRT/ASS/VTT parsing, language detection, VI/JA alignment, offset, furigana splitting, grammar role rules (table of sample sentences), FSRS scheduling wrapper, dictation normalisation and diff.
- `store`: migration test and repository tests against a temp database.
- `media`, `youtube`: tests with fixtures; network test marked ignored by default.
- UI: the whole App in a fake DOM (Vitest) with the Tauri bridge replaced at one place. Tests act as the learner and check what is on the page and which commands were called. Playwright only takes the README images.

## 7. Packaging
- Tauri bundler `.msi` for Windows x64. The installer holds the app and the Visual C++ runtime; Parts and Models are downloaded by the app, never bundled (ADR 0015). Every DLL that Windows does not include ships next to the app; `scripts/check_dlls.py` fails the release otherwise.
- No auto-update in v1.

## 8. Risks
| Risk | Mitigation |
|---|---|
| YouTube changes captions endpoint | One adapter, file fallback always available |
| YouTube embed refuses the webview origin | M2 spike first |
| opus-mt-ja-vi quality is low (BLEU about 20) | Labelled, editable, Learner translation wins |
| Tokenizer lemma or reading wrong | Lemma editable at save, Reading corrections |
| JMdict licence | Attribution in Settings, refresh dict yearly |
