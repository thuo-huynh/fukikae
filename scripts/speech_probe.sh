#!/bin/bash
nproc; lscpu | grep 'Model name'
t(){ echo "== $1"; curl -sS "https://huggingface.co/api/models/$1/tree/main?recursive=1" | jq -r '.[]? | select(.type=="file") | "\(.size) \(.path) \(.lfs.oid // "")"'; }
for r in gn64/cohere-transcribe-2-2b-onnx-int8 whisperian/cohere-transcribe-2.0-onnx onnx-community/cohere-transcribe-2.0-ONNX onnx-community/cohere-transcribe-2.0-nano-ONNX ryusei-46/cohere-transcribe-2-nano-ONNX CohereLabs/cohere-transcribe-2.0-nano ggml-org/Qwen3-ASR-1.7B-GGUF; do t $r; done
echo "== search"; curl -sS "https://huggingface.co/api/models?search=cohere-transcribe-2&limit=100" | jq -r '.[].id'
echo "== datasets"; curl -sS "https://huggingface.co/api/datasets?author=japanese-asr&limit=100" | jq -r '.[] | "\(.id) gated=\(.gated)"' | head -60
for d in japanese-asr/ja_asr.reazonspeech_test japanese-asr/ja_asr.common_voice_8_0 japanese-asr/ja_asr.jsut_basic5000 google/fleurs; do echo "== $d"; curl -sS "https://huggingface.co/api/datasets/$d/tree/main?recursive=1" | jq -r '.[]? | "\(.size) \(.path)"' | grep -i -E 'ja|test|parquet' | head -12; done
for r in gn64/cohere-transcribe-2-2b-onnx-int8 onnx-community/cohere-transcribe-2.0-nano-ONNX CohereLabs/cohere-transcribe-2.0-nano; do echo "== README $r"; curl -sSL "https://huggingface.co/$r/raw/main/README.md" | head -330; done
