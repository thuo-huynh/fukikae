# 006 · Local video import with ffmpeg

Milestone: M1
Blocked by: 003

## Scope

media crate: probe, remux to playable mp4 with stream copy, audio-only transcode when needed, extract embedded subtitle streams. Import command creates Source + Tracks, pairs VI to JA by overlap. Job progress events.

## Done when

An .mkv with embedded JA subs and an .mp4 with two dropped .srt files both import and play in the webview.
