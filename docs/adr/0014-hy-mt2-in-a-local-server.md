# Translation by Hy-MT2 in a local llama.cpp server

Replaces the translation part of ADR 0007 (NLLB in process, Line by Line). ADR 0001 still holds: nothing leaves the computer.

NLLB translated each subtitle Line alone. A Line is often a third of a sentence, so the Vietnamese was stiff and sometimes wrong. The learner asked for natural Vietnamese and a light app.

## Compared on 2026-12-25

The same 21 podcast Lines on a 4-core GitHub runner, processor only:

| Model | Download | Time | Result |
|---|---|---|---|
| TranslateGemma 4B Q4 | 2.5 GB | 64 to 124 s | Repeats earlier Lines when given context, answers in English at times |
| Hy-MT2 1.8B Q4 | 1.1 GB | 12 to 23 s | Natural on most Lines, some slips |
| Hy-MT2 7B Q4 | 4.6 GB | 81 to 190 s | The most natural |

With the final prompt the 1.8B took 30 s and the 7B 190 s for 21 Lines, loading included.

The 1.8B is downloaded for everybody. The 7B is a separate Model the learner may add in Settings, and is used instead when present. Both are Apache 2.0.

## How it works

- Lines are joined into the sentence they came from and sent with ` | ` between them. The answer is cut at the bars. Hy-MT2 kept every bar in the test; with `‖` or a line break it merged about a fifth of the sentences. A wrong count is asked again Line by Line.
- The sentence before and its translation go along as background. An answer that repeats it is refused and asked again without it.
- llama.cpp runs as `llama-server`, a child process on a random local port with a random key. Compiling it in would clash with whisper.cpp, which brings its own copy of ggml. It is downloaded with the Model, so the installer loses onnxruntime.dll and gains nothing.
- The server lives only while a Job translates, because it takes more than 1 GB of memory (about 5 GB for the 7B). On Windows a job object ends it with the app, also after a crash.
- The Vulkan build is used, which also runs on the processor. The graphics card must first translate one easy sentence correctly; if it cannot, or stops later, the processor takes over. **This has not been tried on a real graphics card.**
