#!/bin/bash
set -e
lscpu | grep -oE "Model name.*|avx512_vnni|avx_vnni" | sort -u | paste -sd" " | sed "s/^/CPU /"
what=$1; set_=$2; D=$RUNNER_TEMP/d; mkdir -p $D; H=https://huggingface.co
get(){ curl -fsSL --retry 3 -o "$D/$2" "$H/$1"; }
python3 -m venv $D/v; $D/v/bin/pip install -q numpy soundfile pyarrow tokenizers onnxruntime==$ORTV faster-whisper sherpa-onnx 2>&1 | tail -1 &
case $set_ in
 tv) get datasets/japanese-asr/ja_asr.reazonspeech_test/resolve/main/data/test-00000-of-00002.parquet a.parquet &;;
 read) get datasets/japanese-asr/ja_asr.common_voice_8_0/resolve/main/data/test-00000-of-00001.parquet a.parquet &;;
 pod) get datasets/PlayMaker13/japanese-podcast/resolve/main/data/batch_0-00000-of-00003.parquet a.parquet &;;
 talk) T=HTH-inc/japanese-casual-conversational-speech-golden-dataset-preview; mkdir -p $D/talk; curl -fsS --retry 3 $H/api/datasets/$T | jq -r '.siblings[].rfilename' | grep -E 'wav$|jsonl$|LICENSE' | while read f; do mkdir -p "$D/talk/$(dirname $f)"; curl -fsSL --retry 3 -o "$D/talk/$f" "$H/datasets/$T/resolve/main/$f"; done;;
esac
case ${what%-u8} in
 cohere-nano) R=ryusei-46/cohere-transcribe-2-nano-ONNX/resolve/main; get $R/onnx/encoder_int8h.onnx encoder_int8h.onnx; get $R/onnx/decoder_int8.onnx decoder_int8.onnx; get $R/tokenizer.json tokenizer.json; get $R/alignment_tokenizer/tokenizer.json align.json;;
 cohere-2bq4) R=ryusei-46/cohere-transcribe-2-ONNX/resolve/main; get $R/onnx/encoder_q4.onnx encoder_q4.onnx; get $R/onnx/decoder_q4.onnx decoder_q4.onnx; get $R/tokenizer.json tokenizer.json; get $R/alignment_tokenizer/tokenizer.json align.json; curl -fsSL $H/$R/README.md; curl -s $H/api/models/ryusei-46/cohere-transcribe-2-ONNX | jq -r .sha; sha256sum $D/*.onnx $D/*.json; ls -l $D;;
 cohere-2b) R=gn64/cohere-transcribe-2-2b-onnx-int8/resolve/main; for f in cohere-transcribe-2-2b.int8.onnx transcribe2.int8.data; do get $R/$f $f; done; R=ryusei-46/cohere-transcribe-2-nano-ONNX/resolve/main; get $R/tokenizer.json tokenizer.json; get $R/alignment_tokenizer/tokenizer.json align.json;;
 parakeet) $D/v/bin/python -V >/dev/null 2>&1; mkdir -p $D/pk; for t in asr-models; do u=$(curl -fsSL https://api.github.com/repos/k2-fsa/sherpa-onnx/releases/tags/$t -H "Authorization: Bearer $GH_TOKEN" | jq -r '.assets_url'); for p in 1 2 3 4 5; do curl -fsSL -H "Authorization: Bearer $GH_TOKEN" "$u?per_page=100&page=$p" | jq -r '.[]|"\(.name) \(.size) \(.browser_download_url)"'; done; done > $D/assets; grep -iE "parakeet.*ja" $D/assets; curl -fsSL --retry 3 $(grep -iE "parakeet.*ja.*int8" $D/assets | head -1 | awk '{print $3}') | tar xj -C $D/pk; find $D/pk -type f | head;;
 *) f=ggml-large-v3-turbo-q5_0.bin; [ $what = large ] && f=ggml-large-v3-q5_0.bin; get ggerganov/whisper.cpp/resolve/main/$f model.bin
    git clone -q --depth 1 -b v1.8.3 https://github.com/ggml-org/whisper.cpp $D/wcpp; cmake -S $D/wcpp -B $D/wcpp/build -DCMAKE_BUILD_TYPE=Release -DWHISPER_BUILD_TESTS=OFF >/dev/null; cmake --build $D/wcpp/build -j4 --target whisper-cli >/dev/null;;
esac
wait
$D/v/bin/python -I scripts/eval.py $what $D $set_
