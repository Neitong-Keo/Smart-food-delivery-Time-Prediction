#!/usr/bin/env python3
"""Build the report.

    python3 build.py                  compile the body, then merge the cover pages
    python3 build.py --typst-only     compile the body only
    python3 build.py --merge-only     merge the cover pages into the last body PDF
    python3 build.py --watch          recompile the body on every change
    python3 build.py --watch --merge  recompile and merge on every change

The cover page is part of the Typst body. If out/report-header.pdf exists
(for example a cover exported from Word), its pages are put in front.
"""

import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC_DIR = ROOT / "src"
BODY_TYP = SRC_DIR / "report.typ"
OUT_DIR = ROOT / "out"
BODY_PDF = OUT_DIR / "report-body.pdf"
HEADER_PDF = OUT_DIR / "report-header.pdf"
OUTPUT_PDF = OUT_DIR / "ML_Report.pdf"
REQUIRED_FONTS = ["Times New Roman", "Khmer OS Siemreap", "Fira Code"]
WATCHED = (".typ", ".bib", ".png", ".jpg", ".jpeg", ".webp", ".svg")

RED, GREEN, BLUE, CYAN, GREY, RESET = (
    "\033[91m", "\033[92m", "\033[94m", "\033[96m", "\033[90m", "\033[0m",
)


def typst() -> str:
    return shutil.which("typst") or str(Path.home() / ".typst" / "bin" / "typst")


def check_fonts() -> bool:
    listed = subprocess.run([typst(), "fonts"], capture_output=True, text=True).stdout
    missing = [f for f in REQUIRED_FONTS if f not in listed]
    if missing:
        print(f"{RED}✘ Missing fonts:{RESET} {', '.join(missing)}")
        print("  Rebuild the Docker image:  docker build -t report-typst .")
        return False
    return True


def compile_body() -> bool:
    print(f"{BLUE}⏳ Compiling Typst...{RESET}", flush=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(
        [typst(), "compile", str(BODY_TYP), str(BODY_PDF)],
        capture_output=True,
        text=True,
    )
    font_warnings = [l for l in result.stderr.splitlines() if "unknown font" in l.lower()]
    if font_warnings:
        print(f"{RED}✘ Font fallback detected:{RESET}")
        for line in font_warnings:
            print(f"  {line.strip()}")
        print("  Rebuild the Docker image:  docker build -t report-typst .")
        return False
    if result.returncode != 0:
        print(f"{RED}✘ Compilation failed:{RESET}")
        print(result.stderr)
        return False
    print(f"{GREEN}✔ Body compiled:{RESET} {BODY_PDF}", flush=True)
    return True


def merge() -> None:
    import pikepdf

    if not HEADER_PDF.exists():
        print(f"No {HEADER_PDF.name}: the body, with its own cover page, is the final PDF")
        shutil.copy2(BODY_PDF, OUTPUT_PDF)
        return

    print(f"{BLUE}⏳ Merging cover pages + body...{RESET}", flush=True)
    # Insert the cover pages into the body PDF (rather than copying the body
    # into a new file) so the clickable table of contents keeps working.
    with pikepdf.open(HEADER_PDF) as header, pikepdf.open(BODY_PDF) as body:
        for index, page in enumerate(header.pages):
            body.pages.insert(index, page)
        body.save(OUTPUT_PDF)
    print(f"{GREEN}✔ Merged:{RESET} {OUTPUT_PDF}", flush=True)


def build(with_merge: bool) -> None:
    if compile_body() and with_merge:
        merge()


def snapshot() -> dict[str, float]:
    times = {}
    for root, _, files in os.walk(SRC_DIR):
        for name in files:
            if name.endswith(WATCHED):
                path = os.path.join(root, name)
                try:
                    times[path] = os.path.getmtime(path)
                except OSError:
                    pass
    return times


def watch(with_merge: bool) -> None:
    print(f"{CYAN}👁  Watching {SRC_DIR} for changes... (Ctrl+C to stop){RESET}\n")
    build(with_merge)
    seen = snapshot()
    try:
        while True:
            time.sleep(1)
            now = snapshot()
            if now != seen:
                seen = now
                print(f"{GREY}── File changed, rebuilding...{RESET}")
                build(with_merge)
                print()
    except KeyboardInterrupt:
        print(f"\n{GREY}Stopped.{RESET}")


def main() -> None:
    args = set(sys.argv[1:])
    if "--merge-only" in args:
        merge()
        return
    if not check_fonts():
        sys.exit(1)
    if "--watch" in args:
        watch(with_merge="--merge" in args)
    elif "--typst-only" in args:
        if not compile_body():
            sys.exit(1)
    else:
        build(with_merge=True)
        print(f"Done: {OUTPUT_PDF}")


if __name__ == "__main__":
    main()
