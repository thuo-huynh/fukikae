#!/bin/bash
set -e
lscpu | grep -E "Model name|vnni" | grep -oE "Model name.*|avx512_vnni|avx_vnni" || true
(sudo apt-get update -qq; sudo apt-get install -y -qq ffmpeg) >/tmp/apt.log 2>&1 &
D=$RUNNER_TEMP/d; M=$RUNNER_TEMP/m; mkdir -p $D $M/speech $M/speech-best; H=https://huggingface.co
T=HTH-inc/japanese-casual-conversational-speech-golden-dataset-preview; mkdir -p $D/talk
curl -fsS --retry 3 $H/api/datasets/$T | jq -r '.siblings[].rfilename' | grep -E 'wav$|jsonl$' | while read f; do mkdir -p "$D/talk/$(dirname $f)"; curl -fsSL --retry 3 -o "$D/talk/$f" "$H/datasets/$T/resolve/main/$f"; done
curl -fsSL --retry 3 -o $D/a.parquet $H/datasets/japanese-asr/ja_asr.common_voice_8_0/resolve/main/data/test-00000-of-00001.parquet
cd app
python3 -c '
import json
for m in json.load(open("crates/models/registry.json"))["models"]:
  for f in m["files"]:
    if m["id"].startswith("speech") and f.get("os","linux")=="linux": print(m["id"]+"/"+f["name"],f["url"],f["size"],f["sha256"])' | while read n u s h; do
  curl -fsSL --retry 5 --retry-all-errors -o "$M/$n" "$u"; echo "PIN $n $(stat -c %s "$M/$n") $s $(sha256sum "$M/$n" | cut -c1-64) $h"
  case $n in *.whl) unzip -qo "$M/$n" -d $M/${n%%/*};; esac
done
bash scripts/fetch-unidic.sh
python3 -m venv $D/v; $D/v/bin/pip install -q numpy soundfile pyarrow 2>&1 | grep -v notice || true
wait
export CARGO_PROFILE_RELEASE_LTO=off CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16
FUKIKAE_MODELS=$RUNNER_TEMP/m cargo test -q --release -p fukikae-speech -- --ignored --nocapture 2>&1 | tail -70
cargo build -q --release -p fukikae-speech --example hear
cd ..; export FUKIKAE_UNIDIC=$PWD/app/target/unidic/lindera-unidic
for m in speech speech-best; do for set_ in talk read; do HEAR="$PWD/app/target/release/examples/hear $M/$m" $D/v/bin/python -I probe/scripts/eval.py app-$m $D $set_; done; done
