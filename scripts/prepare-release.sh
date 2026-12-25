#!/usr/bin/env bash
# Fetches what the Windows installer bundles and the repo does not keep:
#   app/binaries/ffmpeg-<triple>.exe, ffprobe-<triple>.exe  (LGPL build, BtbN/FFmpeg-Builds)
#   app/resources/dict.sqlite                               (JMdict from jmdict-simplified + Unihan)
#   app/resources/pdfium.dll                                (PDF text, bblanchon/pdfium-binaries)
#   app/resources/onnxruntime.dll                           (machine translation, microsoft/onnxruntime, ADR 0007)
#   app/binaries/yt-dlp-<triple>.exe                        (YouTube captions and audio, yt-dlp/yt-dlp, ADR 0009)
#   app/resources/{msvcp140,vcruntime140,...}.dll           (Visual C++ runtime, from this machine's Visual Studio)
# Run from the repository root (Git Bash on Windows, or CI).
set -euo pipefail

TRIPLE="${TRIPLE:-x86_64-pc-windows-msvc}"
work="$(mktemp -d)"

# Git Bash on Windows has no unzip; the runners have 7-Zip.
extract() {
  if command -v unzip >/dev/null; then unzip -q "$1" -d "$2"
  else mkdir -p "$2" && 7z x -y -bd -o"$2" "$1" >/dev/null; fi
}
mkdir -p app/binaries app/resources

echo "== ffmpeg (LGPL)"
# BtbN replaces its "latest" assets every day; while that runs the file is briefly missing,
# so fall back to the newest win64 LGPL zip found in its recent releases.
if ! curl -fsSL -o "$work/ffmpeg.zip" https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-lgpl.zip; then
  gh api "repos/BtbN/FFmpeg-Builds/releases?per_page=5" --jq '.[] | .tag_name + ": " + ([.assets[].name | select(test("win64"))] | join(" "))' || true
  url=$(gh api "repos/BtbN/FFmpeg-Builds/releases?per_page=10" \
    --jq '[.[].assets[] | select((.name | test("win64-lgpl")) and (.name | endswith(".zip")) and (.name | test("shared") | not))][0].browser_download_url')
  echo "latest ffmpeg missing, using $url"
  curl -fsSL -o "$work/ffmpeg.zip" "$url"
fi
extract "$work/ffmpeg.zip" "$work/ffmpeg"
cp "$(find "$work/ffmpeg" -name ffmpeg.exe | head -1)" "app/binaries/ffmpeg-$TRIPLE.exe"
cp "$(find "$work/ffmpeg" -name ffprobe.exe | head -1)" "app/binaries/ffprobe-$TRIPLE.exe"

echo "== yt-dlp (Unlicense); the app updates its own copy with -U"
curl -fsSL -o "app/binaries/yt-dlp-$TRIPLE.exe" https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe

echo "== pdfium"
curl -fsSL -o "$work/pdfium.tgz" https://github.com/bblanchon/pdfium-binaries/releases/latest/download/pdfium-win-x64.tgz
mkdir -p "$work/pdfium" && tar -xzf "$work/pdfium.tgz" -C "$work/pdfium"
cp "$work/pdfium/bin/pdfium.dll" app/resources/pdfium.dll
cp "$work/pdfium/LICENSE" app/resources/pdfium-LICENSE.txt 2>/dev/null || true

echo "== onnxruntime (CPU); its version must match ort's api feature in crates/translate"
ORT_VERSION=1.24.1
curl -fsSL -o "$work/ort.zip" "https://github.com/microsoft/onnxruntime/releases/download/v$ORT_VERSION/onnxruntime-win-x64-$ORT_VERSION.zip"
extract "$work/ort.zip" "$work/ort"
cp "$(find "$work/ort" -name onnxruntime.dll | head -1)" app/resources/onnxruntime.dll

echo "== Visual C++ runtime; Windows does not include it and nothing may be left for the learner to install"
# Microsoft allows shipping the files in this Redist folder next to the app.
vcrt="$(ls -d "/c/Program Files/Microsoft Visual Studio"/*/*/VC/Redist/MSVC/*/x64/Microsoft.VC*.CRT 2>/dev/null | grep -v onecore | awk -F/ '{print $(NF-2) "\t" $0}' | sort -V | tail -1 | cut -f2-)"
[ -n "$vcrt" ] || { echo "no Visual C++ Redist folder found"; exit 1; }
echo "from $vcrt"
for f in msvcp140 msvcp140_1 vcruntime140 vcruntime140_1; do cp "$vcrt/$f.dll" "app/resources/$f.dll"; done

echo "== JMdict (jmdict-simplified, English)"
api="https://api.github.com/repos/scriptin/jmdict-simplified/releases/latest"
auth=()
[ -n "${GITHUB_TOKEN:-}" ] && auth=(-H "Authorization: Bearer $GITHUB_TOKEN")
url="$(curl -fsSL "${auth[@]}" "$api" | grep -o '"browser_download_url": *"[^"]*jmdict-eng-[0-9][^"]*\.json\.zip"' | head -1 | sed 's/.*"\(https[^"]*\)"/\1/')"
[ -n "$url" ] || { echo "no jmdict-eng asset found"; exit 1; }
curl -fsSL -o "$work/jmdict.zip" "$url"
extract "$work/jmdict.zip" "$work/jmdict"

echo "== Unihan"
curl -fsSL -o "$work/Unihan.zip" https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip
extract "$work/Unihan.zip" "$work/unihan"

echo "== build dict.sqlite"
rm -f app/resources/dict.sqlite
cargo run --release -q -p fukikae-dict --bin build-dict -- "$(find "$work/jmdict" -name '*.json' | head -1)" "$work/unihan/Unihan_Readings.txt" app/resources/dict.sqlite
ls -la app/binaries app/resources
