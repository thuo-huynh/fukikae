# Captions by Cohere Transcribe 2 instead of Whisper

Replaces the speech part of ADR 0007. ADR 0001 still holds: nothing leaves the computer.

Whisper turbo needed about twice as long as the video on a computer without a graphics card, wrote sentences over music and silence, and broke Lines anywhere.

## Compared on 2026-12-25

On 4-core GitHub runners, processor only. Clips are joined with music and silence between them. The numbers are character error rates, lower is better. Fillers such as あの are left out on both sides for conversation. "Made up" counts characters written over music and silence in all three recordings.

| Model | Download | Speed | Conversation (442 s) | Read sentences (400 s) | TV (767 s) | Made up |
|---|---|---|---|---|---|---|
| Whisper turbo q5, as the app used it | 574 MB | 0.4 to 0.6x | 11.0% | 13.6% | **12.9%** | about 240 |
| **Cohere Transcribe 2 2B, 4 bits** | 1.4 GB | 3 to 8x | **9.2%** | **6.1%** | 16.7% | 0 |
| Cohere Transcribe 2 Nano, int8 | 452 MB | 12 to 38x | 14.0% | 9.1% | 18.4% | 0 |
| Parakeet 0.6B ja | about 600 MB | 14 to 24x | 18.7% | 7.7% | 18.1% | 0 |

Conversation and read speech were scored with the app's own code for the two Cohere Models. TV was scored with a Python version that does not listen again to missed parts.

- For conversation, the closest to a podcast, the 2B is a little better than Whisper turbo and Nano is worse. For read speech both are better.
- **On TV clips Whisper turbo is more accurate than both.** Part of the difference is extra text (5 points for the 2B, 4 for Whisper). Some of that is real speech the reference leaves out; it was not checked by ear.
- The recordings are short, so a difference of a point or two means little.

The learner found Whisper not good enough, so the 2B is downloaded for everybody although it is larger. Nano is a separate Model for weak computers that may be added in Settings and is used when the 2B is absent. All files are Apache 2.0, Silero VAD and onnxruntime are MIT.

Left out: Whisper large-v3 (slower than turbo, and it wrote text over music too), Qwen3-ASR (about 2.5 GB, no times for its text), and the 8-bit files of the 2B, which write garbage on processors without VNNI. The 4-bit ones gave the same score on every processor tried, also without VNNI.

## How it works

- Silero VAD finds who speaks when. The Model hears stretches of at most 15 s with 400 ms around the voices; with 200 ms it lost about twice as many words, and on the whole recording it skipped sentences.
- Where the detector heard at least a second of speech and the Model wrote nothing, the Model listens once more to only that part. This brought back sentences that were missing, and also adds speech from the background.
- The Model's timestamp head times every token (CTC forced alignment, 80 ms steps). Lines end at sentences, at pauses where a phrase ends, and in long sentences at a phrase start from UniDic.
- It runs in process through `ort`. onnxruntime is Microsoft's own build, unpacked from its Python package and downloaded with the Model, so the installer does not grow and whisper.cpp is gone.

## Consequences

- onnxruntime allows one environment per process and stays loaded. The speech Model whose copy is loaded can therefore not be removed until the app restarts; the app says so.
- The 2B takes about 3 GB of memory and Nano 1 to 1.5 GB, only while a Job makes captions.
- Captions made by the app keep the origin `whisper` in the database, so old libraries need no change.
