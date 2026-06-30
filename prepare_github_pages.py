#!/usr/bin/env python3
from __future__ import annotations

from pathlib import Path
import shutil


ROOT = Path(__file__).resolve().parent
DOCS = ROOT / "docs"
STATIC = ROOT / "static"


def copy_file(source: Path, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, destination)


def main() -> None:
    DOCS.mkdir(exist_ok=True)
    copy_file(STATIC / "index.html", DOCS / "index.html")
    copy_file(STATIC / "app.js", DOCS / "static" / "app.js")
    copy_file(STATIC / "styles.css", DOCS / "static" / "styles.css")
    copy_file(STATIC / "events.csv", DOCS / "static" / "events.csv")
    (DOCS / ".nojekyll").write_text("", encoding="utf-8")
    print(f"Prepared GitHub Pages bundle in {DOCS}")


if __name__ == "__main__":
    main()
