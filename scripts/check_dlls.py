"""Fails when a program or DLL we ship needs a DLL that Windows does not include.

    python scripts/check_dlls.py [--path FOLDER] FOLDER [FOLDER...]

Each folder is one installed copy of the app, or one Part it downloaded. The `--path` folder is the one the app puts on
PATH for its child processes: its DLLs count as shipped. Build machines have the Visual C++ runtime in System32, so
"it starts here" proves nothing: 0.4.2 shipped without MSVCP140.dll.
Needs `pip install pefile`.
"""
import argparse
import re
import sys
from pathlib import Path

import pefile

# In System32 only after some installer put them there.
NOT_WINDOWS = re.compile(r"^(msvcp|msvcr|vcruntime|concrt|vccorlib|vcomp|mfc|atl)\d+", re.I)
SYSTEM32 = Path("C:/Windows/System32")


def imports(path):
    pe = pefile.PE(str(path), fast_load=True)
    pe.parse_data_directories([1, 13])  # imports and delay-loaded imports
    for table in ("DIRECTORY_ENTRY_IMPORT", "DIRECTORY_ENTRY_DELAY_IMPORT"):
        for entry in getattr(pe, table, []):
            yield entry.dll.decode().lower()


def missing(folder, on_path):
    # $PLUGINSDIR is the installer's own scratch folder, not part of the app.
    files = [p for p in Path(folder).rglob("*") if p.suffix.lower() in (".exe", ".dll") and "$PLUGINSDIR" not in p.parts]
    if not files:
        sys.exit(f"{folder}: no program or DLL found")
    shipped = {p.name.lower() for p in files} | on_path
    for p in files:
        for dll in sorted(set(imports(p)) - shipped):
            in_windows = dll.startswith(("api-ms-win-", "ext-ms-")) or not SYSTEM32.exists() or (SYSTEM32 / dll).exists()
            if NOT_WINDOWS.match(dll) or not in_windows:
                yield f"{folder}: {p.name} needs {dll}, which is neither shipped nor part of Windows"


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--path", type=Path)
    args.add_argument("folders", nargs="+")
    args = args.parse_args()
    # Windows looks for a program's DLLs in the PATH folders themselves, not below them.
    on_path = {p.name.lower() for p in args.path.glob("*.dll")} if args.path else set()
    problems = [m for folder in args.folders for m in missing(folder, on_path)]
    print("\n".join(problems) or "every DLL is shipped or part of Windows")
    sys.exit(1 if problems else 0)
