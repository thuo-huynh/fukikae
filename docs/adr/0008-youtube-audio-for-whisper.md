# Download only the audio of a YouTube video that has no Japanese captions

Supersedes the "never download" part of ADR 0002.

Learners want to paste any YouTube link and get Japanese lines with a Vietnamese side, with no other step. Most videos they paste have no Japanese captions, and without the audio Whisper cannot help. So when a YouTube Source has no Japanese track, Fukikae downloads the audio stream alone (never the video) from the same `ANDROID_VR` player response used for captions, decodes it with ffmpeg, runs Whisper on it, then translates the new lines with NLLB. The audio file sits in the app cache only while Whisper runs and is deleted afterwards, whether the job finishes, fails or is stopped. Playback still uses YouTube's embedded player.

The learner chose this knowing that downloading from YouTube goes against YouTube's terms of service. Fukikae is for personal, non-commercial use, keeps nothing it downloaded, and does it only for videos that offer no Japanese captions.

## Considered

- Keep ADR 0002 and ask for a subtitle file: rejected, the learner wants paste-and-go.
- Record the embedded player's sound: not possible from the IFrame player inside WebView2.
- Bundle yt-dlp: a large, fast-moving extra program; the player response already carries plain audio URLs. (Reversed the same day by ADR 0009.)

## Consequences

- Only audio formats that come with a direct URL are used (AAC itag 140 first). Formats that need a signature are skipped, and the learner is told YouTube refused the audio and can still drop a subtitle file.
- Captions and translation start by themselves when the models are installed. When a model is missing, the learner is asked once to download it, then everything continues.
- Like the captions, this breaks when YouTube changes and stays in `crates/youtube`. It cannot be tested from CI; `download_stream` is tested against a local server.
