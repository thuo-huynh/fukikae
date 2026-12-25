#!/usr/bin/env bash
# Fetches what the Windows installer bundles and the repo does not keep. That is only what the app
# cannot start or work without; the rest is downloaded by the app itself (ADR 0015).
#   app/resources/onnxruntime.dll                      (machine translation, microsoft/onnxruntime, ADR 0007)
#   app/resources/{msvcp140,vcruntime140,...}.dll      (Visual C++ runtime, from this machine's Visual Studio)
# Run from the repository root (Git Bash on Windows, or CI).
set -euo pipefail

work="$(mktemp -d)"

# Git Bash on Windows has no unzip; the runners have 7-Zip.
extract() {
  if command -v unzip >/dev/null; then unzip -q "$1" -d "$2"
  else mkdir -p "$2" && 7z x -y -bd -o"$2" "$1" >/dev/null; fi
}
mkdir -p app/resources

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

ls -la app/resources
