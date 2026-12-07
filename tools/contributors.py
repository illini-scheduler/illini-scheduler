"""The footer's thank-you list (web/lib/contributors.ts and web/public/contributors/, DECISIONS D142).

Everyone who has committed to this repository or illini-scheduler/data, most commits first, without bots. Names
already in the list are kept as written; a new contributor gets their GitHub profile name, or their login when they
have none, and their avatar saved at 96 px so the footer makes no request to GitHub. Nobody is ever taken off.

    python -m tools.contributors    # needs `gh`, signed in (GH_TOKEN in Actions)

contributors.yml runs it every Monday and, when something changed, pushes a branch and opens an issue to merge it.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
TS = ROOT / "web" / "lib" / "contributors.ts"
AVATARS = ROOT / "web" / "public" / "contributors"
REPOS = ("illini-scheduler/illini-scheduler", "illini-scheduler/data")

START = "export const CONTRIBUTORS: Contributor[] = [\n"
ENTRY = re.compile(r'\{ login: "([^"]+)", name: ("(?:[^"\\]|\\.)*") \}')


def gh(path: str) -> Any:
    out = subprocess.run(["gh", "api", path], check=True, capture_output=True, text=True).stdout
    return json.loads(out) if out.strip() else None


def read_list(ts: str) -> list[tuple[str, str]]:
    """The (login, name) pairs in contributors.ts, in order."""
    block = ts[ts.index(START) + len(START) : ts.index("];", ts.index(START))]
    return [(login, json.loads(name)) for login, name in ENTRY.findall(block)]


def write_list(ts: str, people: list[tuple[str, str]]) -> str:
    """contributors.ts with its list replaced by `people`."""
    start = ts.index(START) + len(START)
    end = ts.index("];", start)
    body = "".join(f'  {{ login: "{login}", name: {json.dumps(name)} }},\n' for login, name in people)
    return ts[:start] + body + ts[end:]


def is_bot(c: dict[str, Any]) -> bool:
    return c.get("type") == "Bot" or str(c.get("login", "")).endswith("[bot]")


def commit_counts(pages: list[list[dict[str, Any]]]) -> dict[str, int]:
    """Commits per login across the repositories' contributor lists, bots left out."""
    counts: dict[str, int] = {}
    for page in pages:
        for c in page:
            if not is_bot(c):
                counts[c["login"]] = counts.get(c["login"], 0) + int(c.get("contributions", 0))
    return counts


def merge(old: list[tuple[str, str]], counts: dict[str, int], name_of: dict[str, str]) -> list[tuple[str, str]]:
    """Most commits first (login breaks a tie); old names kept, new ones from `name_of`; nobody dropped."""
    names = {login.lower(): (login, name) for login, name in old}
    for login in counts:
        if login.lower() not in names:
            names[login.lower()] = (login, name_of.get(login) or login)
    total = {login.lower(): n for login, n in counts.items()}
    return sorted(names.values(), key=lambda p: (-total.get(p[0].lower(), 0), p[0].lower()))


def main() -> int:
    pages = [gh(f"repos/{repo}/contributors?per_page=100") or [] for repo in REPOS]
    counts = commit_counts(pages)
    avatar = {c["login"]: c["avatar_url"] for page in pages for c in page}
    ts = TS.read_text(encoding="utf-8")
    old = read_list(ts)
    known = {login.lower() for login, _ in old}
    new = [login for login in counts if login.lower() not in known]
    name_of = {login: (gh(f"users/{login}") or {}).get("name") or login for login in new}
    people = merge(old, counts, name_of)
    TS.write_text(write_list(ts, people), encoding="utf-8", newline="\n")
    for login, _ in people:
        path = AVATARS / f"{login.lower()}.png"
        if not path.exists() and login in avatar:
            sep = "&" if "?" in avatar[login] else "?"
            with urllib.request.urlopen(f"{avatar[login]}{sep}s=96", timeout=30) as r:  # noqa: S310 (GitHub's https URL)
                path.write_bytes(r.read())
    print(f"{len(people)} contributors; new: {', '.join(new) or 'none'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
