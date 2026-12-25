# Tickets

One file per ticket. Work top to bottom inside a milestone; a ticket starts only when everything in its Blocked by line is done. Spec: ../spec.md.

| # | Milestone | Ticket | Blocked by |
|---|---|---|---|
| 001 | M1 | Scaffold workspace and app shell | – |
| 002 | M1 | Subtitle parsing and language detection in core | 001 |
| 003 | M1 | Database schema and repositories | 001 |
| 004 | M1 | Dictionary build and lookup | 001 |
| 005 | M1 | Tokenizer, furigana and grammar roles | 002 |
| 006 | M1 | Local video import with ffmpeg | 003 |
| 007 | M1 | Study screen: player, Lines, side panel | 005, 006 |
| 008 | M1 | Lookup popup and saving words | 004, 007 |
| 009 | M1 | Review with FSRS | 008 |
| 010 | M1 | Home, Library, first run and Settings basics | 006, 009 |
| 011 | M1 | Windows installer | 010 |
| 012 | M2 | Spike: YouTube IFrame player inside the webview | 011 |
| 013 | M2 | YouTube captions adapter and Source | 012 |
| 014 | M3 | Model manager | 011 |
| 015 | M3 | Whisper captions for local video | 014 |
| 016 | M3 | Spike then build Machine translation | 014 |
| 017 | M3 | Voice: original clip first, VOICEVOX fallback | 014 |
| 018 | M4 | Shadowing | 011 |
| 019 | M4 | Dictation | 005 |
| 020 | M4 | PDF and pasted text Sources | 005, 010 |
| 021 | M3 | Models smoke workflow | 014 |
| 022 | 0.5.0 | Ready after install | 014 |
| 023 | 0.8.0 | Natural translation | 016 |
| 024 | 0.9.0 | Better captions from speech | 015 |
| 025 | | Vietnamese meanings | 008, 022 |

Order chosen 2026-12-15: M4 (018, 019) first, then M3 (014, 021, 015, 016, 017).
