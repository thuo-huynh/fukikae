#!/bin/bash
g(){ echo "==FILE $1 $2"; curl -sSL "https://huggingface.co/$1/resolve/main/$2"; echo; }
g ryusei-46/cohere-transcribe-2-nano-ONNX README.md
g ryusei-46/cohere-transcribe-2-nano-ONNX scripts/export_onnx.py
g ryusei-46/cohere-transcribe-2-nano-ONNX config.json
g CohereLabs/cohere-transcribe-2.0-nano README.md
g CohereLabs/cohere-transcribe-2.0-nano processor_config.json
g ggml-org/cohere-transcribe-2.0-nano-GGUF README.md
for r in ggml-org/cohere-transcribe-2.0-nano-GGUF ggml-org/cohere-transcribe-2.0-GGUF; do echo "== $r"; curl -sS "https://huggingface.co/api/models/$r/tree/main" | jq -r '.[]|"\(.size) \(.path)"'; done
pip install -q --target /tmp/tf "transformers>=5.27.0" --no-deps 2>&1 | tail -1
cd /tmp/tf/transformers/models && ls -d *cohere*; for f in cohere*/processing_*.py cohere*/feature_extraction_*.py; do echo "==FILE $f"; cat $f; done
