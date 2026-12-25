#!/usr/bin/env bash
# Puts the UniDic the app downloads (crates/models/registry.json) where the tests look for it
# (.cargo/config.toml). Does nothing when that version is already there.
set -euo pipefail
cd "$(dirname "$0")/.."
read -r name url sha < <(python3 -c '
import json
f = next(m for m in json.load(open("crates/models/registry.json"))["models"] if m["id"] == "words")["files"][0]
print(f["name"], f["url"], f["sha256"])')
[ -f "target/unidic/$name.ok" ] && exit 0
mkdir -p target/unidic
curl -fsSL --retry 3 -o target/unidic.zip "$url"
echo "$sha  target/unidic.zip" | sha256sum -c -
unzip -qo target/unidic.zip -d target/unidic
rm target/unidic.zip
touch "target/unidic/$name.ok"
