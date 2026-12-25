# Captions by Cohere Transcribe 2 Nano instead of Whisper

Replaces the speech part of ADR 0007. ADR 0001 still holds: nothing leaves the computer.

Whisper turbo needed about twice as long as the video on a computer without a graphics card, wrote sentences over music and silence, and broke Lines anywhere.

## Compared on 2026-12-25

On a 4-core GitHub runner, processor only: 383 s of Japanese TV clips with music and silence between them, and 221 s of read sentences. "Wrong" is the character error rate. "Made up" counts characters written over music and silence.

| Model | Download | Speed | TV wrong | Read wrong | Made up |
|---|---|---|---|---|---|
| Whisper turbo q5, as the app used it | 574 MB | 0.5x | 9.2% | not measured | 43 |
| Whisper large-v3 q5, voice detection, beam | 1.1 GB | 0.6 to 1x | 19.4% | 11.8% | 40 + 31 |
| Cohere Transcribe 2, 2B | 2.3 GB | 11x | 14.6% | 9.8% | 0 |
| Cohere Transcribe 2 Nano, the app's code | 452 MB | 12 to 16x | 11.9 to 16.1% | 11.3% | 2 |

On the TV clips Nano is **not** more accurate than turbo by this measure. Of its 16.1%, 10.1 points are extra text. Some of that is real speech that the reference leaves out (a second model heard one such sentence too); the rest was not checked by ear. Its wrong characters (2.9%) are fewer than turbo's (4.3%), its missing ones (3.1%) more (2.2%). The two Cohere rows were measured with different voice detection settings, so they do not show that Nano beats the 2B. Nano is chosen for its speed, the absence of made-up text and its size.

Qwen3-ASR was left out: about 2.5 GB, and no times for its text.

## How it works

- Silero VAD finds who speaks when. The Model hears stretches of at most 15 s with 400 ms around the voices; with 200 ms it lost about twice as many words, and on the whole recording it skipped sentences.
- Where the detector heard at least a second of speech and the Model wrote nothing, the Model listens once more to only that part. This brought back sentences that were missing, and also adds speech from the background.
- The Model's timestamp head times every token (CTC forced alignment, 80 ms steps). Lines end at sentences, at pauses where a phrase ends, and in long sentences at a phrase start from UniDic.
- It runs in process through `ort`. onnxruntime is Microsoft's own build, unpacked from its Python package and downloaded with the Model, so the installer does not grow and whisper.cpp is gone.

## Consequences

- onnxruntime allows one environment per process and stays loaded. The speech Model can therefore not be removed after it was used until the app restarts; the app says so.
- It needs about 2 GB of free memory while it writes.
- Text differs a little from one processor to another.
- Captions made by the app keep the origin `whisper` in the database, so old libraries need no change.
