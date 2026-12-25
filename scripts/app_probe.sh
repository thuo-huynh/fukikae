#!/bin/bash
set -e
lscpu | grep -E "Model name|vnni" | grep -oE "Model name.*|avx512_vnni|avx_vnni" || true
(sudo apt-get update -qq; sudo apt-get install -y -qq ffmpeg) >/tmp/apt.log 2>&1 &
D=$RUNNER_TEMP/d; M=$RUNNER_TEMP/m/speech; mkdir -p $D $M; H=https://huggingface.co
curl -sS $H/api/models/ryusei-46/cohere-transcribe-2-nano-ONNX | jq -r '"REVISION \(.sha)"'
curl -fsSL -o $D/reazon.parquet $H/datasets/japanese-asr/ja_asr.reazonspeech_test/resolve/main/data/test-00000-of-00002.parquet
curl -fsSL -o $D/cv.parquet $H/datasets/japanese-asr/ja_asr.common_voice_8_0/resolve/main/data/test-00000-of-00001.parquet
cd app
python3 -c '
import json
for f in next(m for m in json.load(open("crates/models/registry.json"))["models"] if m["id"]=="speech")["files"]:
    if f.get("os","linux")=="linux": print(f["name"],f["url"],f["size"],f["sha256"])' | while read n u s h; do
  curl -fsSL -o "$M/$n" "$u"; echo "PIN $n $(stat -c %s "$M/$n") $s $(sha256sum "$M/$n" | cut -c1-64) $h"
  case $n in *.whl) unzip -qo "$M/$n" -d $M;; esac
done
bash scripts/fetch-unidic.sh
python3 -m venv $D/v; $D/v/bin/pip install -q numpy soundfile pyarrow 2>&1 | grep -v notice || true
wait
export CARGO_PROFILE_RELEASE_LTO=off CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16
FUKIKAE_MODELS=$RUNNER_TEMP/m cargo test -q --release -p fukikae-speech -- --ignored --nocapture 2>&1 | tail -70
cargo build -q --release -p fukikae-speech --example hear
cd ..; FUKIKAE_UNIDIC=$PWD/app/target/unidic/lindera-unidic HEAR="$PWD/app/target/release/examples/hear $M" $D/v/bin/python -I probe/scripts/eval.py app $D
