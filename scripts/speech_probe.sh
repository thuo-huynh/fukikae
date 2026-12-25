#!/bin/bash
set -e
what=$1; D=$RUNNER_TEMP/d; mkdir -p $D; H=https://huggingface.co
get(){ curl -fsSL --retry 3 -o "$D/$2" "$H/$1"; }
python3 -m venv $D/v; $D/v/bin/pip install -q numpy soundfile pyarrow tokenizers onnxruntime==1.24.1 faster-whisper 2>&1 | tail -1 &
get datasets/japanese-asr/ja_asr.reazonspeech_test/resolve/main/data/test-00000-of-00002.parquet reazon.parquet &
get datasets/japanese-asr/ja_asr.common_voice_8_0/resolve/main/data/test-00000-of-00001.parquet cv.parquet &
case $what in
 cohere-nano) R=ryusei-46/cohere-transcribe-2-nano-ONNX/resolve/main; get $R/onnx/encoder_int8h.onnx encoder_int8h.onnx; get $R/onnx/decoder_int8.onnx decoder_int8.onnx; get $R/tokenizer.json tokenizer.json; get $R/alignment_tokenizer/tokenizer.json align.json;;
 cohere-2b) R=gn64/cohere-transcribe-2-2b-onnx-int8/resolve/main; for f in cohere-transcribe-2-2b.int8.onnx transcribe2.int8.data; do get $R/$f $f; done; R=ryusei-46/cohere-transcribe-2-nano-ONNX/resolve/main; get $R/tokenizer.json tokenizer.json; get $R/alignment_tokenizer/tokenizer.json align.json;;
 *) f=ggml-large-v3-turbo-q5_0.bin; [ $what = large ] && f=ggml-large-v3-q5_0.bin; get ggerganov/whisper.cpp/resolve/main/$f model.bin
    git clone -q --depth 1 -b v1.8.3 https://github.com/ggml-org/whisper.cpp $D/wcpp; cmake -S $D/wcpp -B $D/wcpp/build -DCMAKE_BUILD_TYPE=Release -DWHISPER_BUILD_TESTS=OFF >/dev/null; cmake --build $D/wcpp/build -j4 --target whisper-cli >/dev/null;;
esac
wait
$D/v/bin/python -I scripts/eval.py $what $D
