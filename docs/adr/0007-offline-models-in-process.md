# Offline Models run inside the app from downloaded files

> The speech part (Whisper) is replaced by ADR 0016.

Whisper, translation and voice run inside the Fukikae process, from Model files the learner downloads once through the Model manager. No Python, no separate server, no cloud call (ADR 0001).

- **Speech**: `whisper-rs` compiles whisper.cpp into the app (CPU). Model `ggml-large-v3-turbo-q5_0.bin` from Hugging Face: much better Japanese than `small` for about the same download (550 MB vs 470 MB), at roughly half the speed. GPU is left for later.
- **Translation**: NLLB-200 distilled 600M (int8 ONNX export, Xenova) with its `tokenizer.json`, run through `ort` with onnxruntime loaded at run time from a DLL shipped next to the app, and the `tokenizers` crate. Greedy decoding, Line by Line. Chosen over opus-mt-ja-vi because its Japanese → Vietnamese output is clearly better and its ONNX files are ready to use, while opus-mt needed CTranslate2 built for each platform. NLLB's licence is CC BY-NC 4.0, which fits the app's noncommercial licence (ADR 0005).
- **Voice**: VOICEVOX CORE 0.16 through its C API, loaded at run time with `libloading`. The voice Model is one download holding the core library, VOICEVOX's onnxruntime build, the Open JTalk dictionary and one voice file. Each voice has terms requiring the credit "VOICEVOX:<name>", shown wherever it speaks.

Every Model file has a pinned URL, size and sha256 in the registry, so a broken or swapped download is refused. Downloads resume from a `.part` file. Because this session's cloud machine cannot reach Hugging Face, a manual GitHub Actions workflow (`models-smoke`) downloads the real Models and runs the ignored end-to-end tests; its log is where the pinned hashes come from.

onnxruntime is version 1.24.1. 1.22 aborts on start with `ort` 2.0.0-rc.15 (an assertion on an empty execution-provider device list), so the version is pinned in `scripts/prepare-release.sh` and the models-smoke workflow together.
