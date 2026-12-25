#!/usr/bin/env bash
# Fetches what the Windows installer bundles and the repo does not keep. That is only what the app
# cannot start or work without; the rest is downloaded by the app itself (ADR 0015).
#   app/resources/{msvcp140,vcruntime140,...}.dll      (Visual C++ runtime, from this machine's Visual Studio)
#   app/installer/ui/target/.../fukikae_setup.dll       (the window of the installer, ADR 0016)
# Run from the repository root (Git Bash on Windows, or CI).
set -euo pipefail

mkdir -p app/resources

echo "== Visual C++ runtime; Windows does not include it and nothing may be left for the learner to install"
# Microsoft allows shipping the files in this Redist folder next to the app.
vcrt="$(ls -d "/c/Program Files/Microsoft Visual Studio"/*/*/VC/Redist/MSVC/*/x64/Microsoft.VC*.CRT 2>/dev/null | grep -v onecore | awk -F/ '{print $(NF-2) "\t" $0}' | sort -V | tail -1 | cut -f2-)"
[ -n "$vcrt" ] || { echo "no Visual C++ Redist folder found"; exit 1; }
echo "from $vcrt"
for f in msvcp140 msvcp140_1 vcruntime140 vcruntime140_1; do cp "$vcrt/$f.dll" "app/resources/$f.dll"; done

# Tags before 0.10 have no window of their own; release.yml can still build them again.
if [ -d app/installer/ui ]; then
  echo "== The installer's window, 32-bit like NSIS"
  rustup target add i686-pc-windows-msvc
  # From its own folder, for the settings in its .cargo.
  (cd app/installer/ui && cargo build --release --locked --target i686-pc-windows-msvc)
fi

ls -la app/resources
