"""What the site deploys from illini-scheduler/data's site-data branch (#470, D151.4).

GitHub Pages serves every file under web/public/data/ on the site's own origin, the one that holds the sign-in token,
so an .html file or an XHTML-namespace .xml file there could run script on the site. tools/site-data.sh runs this on
the branch before it replaces web/public/data/; anything outside the allow-list fails the step and names the file.

    python tools/site_data_check.py DIR
"""

from __future__ import annotations

import json
import os
import re
import stat
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

# Where each kind of file may be: top-level JSON, course/<SUBJECT>/<number>.json, degrees/<id>.json and the seat feeds
# feeds/<SUBJECT>/<number>.xml (RSS 2.0, linked from course pages).
ALLOWED = [
    re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]*\.json"),
    re.compile(r"course/[A-Z0-9]{2,6}/[A-Za-z0-9][A-Za-z0-9_-]*\.json"),
    re.compile(r"degrees/[A-Za-z0-9][A-Za-z0-9_-]*\.json"),
    re.compile(r"feeds/[A-Z0-9]{2,6}/[A-Za-z0-9][A-Za-z0-9_-]*\.xml"),
]
# The export on 2026-12-08: 14,511 files, 58.9 MB. A deploy outside 20% of these fails, so a flood or a near-empty
# export is loud; raise them on purpose when the export grows (a new kind of file, a much bigger term).
EXPECTED_FILES = 14_511
EXPECTED_BYTES = 58_918_564
TOLERANCE = 0.2
MAX_FILE_BYTES = 5_000_000
# Namespaces a browser would render as a page and run script in, if an .xml file declared them
ACTIVE_NAMESPACES = (
    "http://www.w3.org/1999/xhtml",
    "http://www.w3.org/2000/svg",
    "http://www.w3.org/1998/Math/MathML",
    "http://www.w3.org/1999/XSL/Transform",
)
XML_REFUSED = ("<!DOCTYPE", "<!ENTITY", "<?xml-stylesheet")


def check_xml(text: str) -> str | None:
    """Why a feed isn't a plain RSS document, or None when it is."""
    # a DOCTYPE or ENTITY is refused before parsing, so the stdlib parser never meets an external or nested entity
    for bad in XML_REFUSED:
        if bad.lower() in text.lower():
            return f"has {bad}"
    if any(ns in text for ns in ACTIVE_NAMESPACES):
        return "declares an XHTML, SVG, MathML or XSLT namespace"
    try:
        root = ET.fromstring(text)
    except ET.ParseError as e:
        return f"isn't XML ({e})"
    if root.tag != "rss":
        return f"its root is <{root.tag}>, not <rss>"
    # Checked on the parsed tree too, since the text check can't see a namespace spelled with character references
    # (`&#120;html`): the feeds use plain RSS 2.0, so any namespaced element or attribute, other than xml:lang and
    # the like, and any on... attribute is refused.
    for el in root.iter():
        if not isinstance(el.tag, str) or el.tag.startswith("{"):
            return f"has a namespaced element <{el.tag}>"
        if el.tag.lower() == "script":
            return "has a <script> element"
        for name in el.attrib:
            if name.startswith("{") and not name.startswith("{http://www.w3.org/XML/1998/namespace}"):
                return f"has a namespaced attribute {name}"
            if name.lower().startswith("on"):
                return f"has an event attribute {name}"
    return None


def check(root: Path, expected_files: int = EXPECTED_FILES, expected_bytes: int = EXPECTED_BYTES) -> list[str]:
    """Every problem with the export at `root`, each naming the file. Empty means it may be deployed."""
    problems: list[str] = []
    if not (root / "meta.json").is_file():
        problems.append("meta.json: missing")
    files = 0
    size = 0
    for here, dirs, names in os.walk(root, followlinks=False):
        for d in list(dirs):
            p = Path(here, d)
            rel = p.relative_to(root).as_posix()
            if p.is_symlink():
                problems.append(f"{rel}: a symlink")
                dirs.remove(d)
            elif d.startswith("."):
                problems.append(f"{rel}: a hidden folder")
                dirs.remove(d)
        for name in names:
            p = Path(here, name)
            rel = p.relative_to(root).as_posix()
            st = p.lstat()
            if stat.S_ISLNK(st.st_mode):
                problems.append(f"{rel}: a symlink")
                continue
            if not stat.S_ISREG(st.st_mode):
                problems.append(f"{rel}: not a regular file")
                continue
            files += 1
            size += st.st_size
            if not any(r.fullmatch(rel) for r in ALLOWED):
                problems.append(f"{rel}: not a file the site serves (only .json, and .xml under feeds/)")
                continue
            if st.st_mode & 0o111:
                problems.append(f"{rel}: executable")
            if st.st_size > MAX_FILE_BYTES:
                problems.append(f"{rel}: {st.st_size:,} bytes, over {MAX_FILE_BYTES:,}")
                continue
            text = p.read_bytes().decode("utf-8", errors="replace")
            if rel.endswith(".json"):
                try:
                    json.loads(text)
                except ValueError as e:
                    problems.append(f"{rel}: isn't JSON ({e})")
            else:
                why = check_xml(text)
                if why:
                    problems.append(f"{rel}: {why}")
    for what, n, want in (("files", files, expected_files), ("bytes", size, expected_bytes)):
        if abs(n - want) > want * TOLERANCE:
            problems.append(
                f"{n:,} {what}, more than {TOLERANCE:.0%} from the {want:,} expected "
                f"(EXPECTED_{what.upper()} in tools/site_data_check.py)"
            )
    return problems


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    problems = check(Path(argv[1]))
    for p in problems[:50]:
        print(f"site-data: {p}", file=sys.stderr)
    if len(problems) > 50:
        print(f"site-data: and {len(problems) - 50} more", file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
