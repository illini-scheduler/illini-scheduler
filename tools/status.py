"""The status page's file, status/status.json, and the check that keeps it honest (docs/STATUS.md, DECISIONS D124).

    python -m tools.status show
    python -m tools.status check            # status.yml, every 30 minutes: opens and resolves its own incidents
    python -m tools.status open --id ID --title T --impact minor|major|maintenance --components data,site --text T
    python -m tools.status update --id ID --status investigating|identified|monitoring|resolved --text T
    python -m tools.status resolve --id ID --text T [--report R]
    python -m tools.status report --id ID --text R
    python -m tools.status banner --level info|operational|maintenance|warning|outage --text T
                                  [--until 2026-12-06T12:00:00Z]
    python -m tools.status banner --clear
    python -m tools.status maintenance --id ID --title T --components site --starts ISO --ends ISO --text T

Updates say what's wrong and what to do, not who wrote them (D126.1); git history has that. The site
(web/lib/status.ts) reads the same file, from its build and live from GitHub.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
FILE = ROOT / "status" / "status.json"
SITE = "https://illini-scheduler.github.io/illini-scheduler/"
API_HEALTH = "https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api/health"
DEPLOYS = (
    "https://api.github.com/repos/illini-scheduler/illini-scheduler/actions/workflows/pages.yml/runs"
    "?branch=main&status=completed&per_page=1"
)
# Supabase Auth's public settings, read with the publishable key (public by design, web/lib/backend.ts): which sign-in
# methods are on (#463, DECISIONS D149.6)
AUTH_SETTINGS = "https://gdohyixadwipbmeennlt.supabase.co/auth/v1/settings"
PUBLISHABLE_KEY = "sb_publishable_Rv2t1oQS5KR-J7QN5gD1ow_i5fXtz6v"
AUTH_OFF = ("email", "phone", "anonymous_users")  # the site signs in only with Google and Microsoft
API_SOURCE = "cis-api"  # the data repository's label for a term read from the Course Explorer API
STALE = timedelta(hours=48)
PHASES = ("investigating", "identified", "monitoring", "resolved")
IMPACTS = ("minor", "major", "maintenance")
LEVELS = ("info", "operational", "maintenance", "warning", "outage")

Fetch = Callable[[str, dict[str, str]], tuple[int, bytes]]


def iso(t: datetime) -> str:
    return t.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_time(s: Any) -> datetime | None:
    try:
        t = datetime.fromisoformat(str(s))
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=UTC)


def load(path: Path = FILE) -> dict[str, Any]:
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return data


def save(s: dict[str, Any], now: datetime, path: Path = FILE) -> None:
    bad = problems(s)
    if bad:
        raise SystemExit("status.json would be invalid:\n  " + "\n  ".join(bad))
    s["updated_at"] = iso(now)
    path.write_text(json.dumps(s, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def problems(s: dict[str, Any]) -> list[str]:
    """What's wrong with a status file, as the site would refuse it (parseStatus in web/lib/status.ts)."""
    out: list[str] = []
    if s.get("version") != 1:
        out.append("version must be 1")
    comps = {c.get("id") for c in s.get("components") or [] if isinstance(c, dict) and c.get("name")}
    if not comps:
        out.append("components must list at least one {id, name}")
    ids: set[str] = set()
    for i in s.get("incidents") or []:
        iid = str(i.get("id"))
        if iid in ids:
            out.append(f"{iid}: the id is used twice")
        ids.add(iid)
        if not i.get("title"):
            out.append(f"{iid}: no title")
        if i.get("impact") not in IMPACTS:
            out.append(f"{iid}: impact must be one of {', '.join(IMPACTS)}")
        if not set(i.get("components") or []) <= comps or not i.get("components"):
            out.append(f"{iid}: components must be some of {', '.join(sorted(c for c in comps if c))}")
        if not parse_time(i.get("started_at")) or (i.get("resolved_at") and not parse_time(i["resolved_at"])):
            out.append(f"{iid}: started_at and resolved_at must be ISO times")
        ups = i.get("updates") or []
        if not ups:
            out.append(f"{iid}: no updates")
        for u in ups:
            if u.get("status") not in PHASES or not u.get("text") or not parse_time(u.get("at")):
                out.append(f"{iid}: each update needs at, a status ({', '.join(PHASES)}) and text")
    for m in s.get("maintenance") or []:
        if not (m.get("id") and m.get("title") and parse_time(m.get("starts_at")) and parse_time(m.get("ends_at"))):
            out.append(f"maintenance {m.get('id')}: needs id, title, starts_at and ends_at")
    b = s.get("banner")
    if b is not None and (b.get("level") not in LEVELS or not b.get("text")):
        out.append(f"banner: needs text and a level ({', '.join(LEVELS)})")
    if not isinstance(s.get("maintenance"), list) or not isinstance(s.get("incidents"), list):
        out.append("incidents and maintenance must be lists")
    return out


def find(s: dict[str, Any], iid: str) -> dict[str, Any]:
    for i in s["incidents"]:
        if i["id"] == iid:
            return i  # type: ignore[no-any-return]
    live = ", ".join(i["id"] for i in s["incidents"] if not i["resolved_at"])
    raise SystemExit(f"No incident {iid!r}. Open ones: {live or 'none'}")


def open_incident(s: dict[str, Any], *, iid: str, title: str, impact: str, components: list[str], text: str,
                  now: datetime, auto: str | None = None, quiet: bool = False) -> dict[str, Any]:
    if any(i["id"] == iid for i in s["incidents"]):
        raise SystemExit(f"An incident {iid!r} already exists: post an update to it instead")
    inc = {"id": iid, "title": title, "impact": impact, "components": components, "started_at": iso(now),
           "resolved_at": None, "auto": auto, "quiet": quiet,
           "updates": [{"at": iso(now), "status": "investigating", "text": text}], "report": None}
    s["incidents"].insert(0, inc)
    return inc


def add_update(s: dict[str, Any], iid: str, status: str, text: str, now: datetime) -> dict[str, Any]:
    inc = find(s, iid)
    inc["updates"].insert(0, {"at": iso(now), "status": status, "text": text})
    inc["resolved_at"] = iso(now) if status == "resolved" else None  # an update after resolved reopens it
    return inc


# The check ---------------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Finding:
    key: str
    component: str
    impact: str
    title: str
    text: str
    quiet: bool = False


RESOLVED = {
    "site-down": "The site loads again.",
    "api-down": "The API answers again, so AI apps work again.",
    "data-backup": "Both terms come from Course Explorer again, with section restrictions and professors.",
    "data-stale": "The course data is up to date again.",
    "deploys-failing": "The last deploy passed its checks, so the site is up to date again.",
    "auth-open": "Sign-in is back to Illinois accounts through Google and Microsoft only.",
}


def http(url: str, headers: dict[str, str]) -> tuple[int, bytes]:
    req = urllib.request.Request(url, headers={"User-Agent": "illini-scheduler-status", **headers})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return int(r.status), r.read()
    except urllib.error.HTTPError as e:
        return e.code, b""
    except (urllib.error.URLError, TimeoutError, OSError):
        return 0, b""


def get(fetch: Fetch, url: str, sleep: Callable[[float], None], tries: int = 3, headers: dict[str, str] | None = None,
        ) -> tuple[int, bytes]:
    """The answer, asked again after 20 seconds up to `tries` times while it isn't a 200 (a blip isn't an outage)."""
    code, body = 0, b""
    for n in range(tries):
        code, body = fetch(url, headers or {})
        if code == 200:
            break
        if n < tries - 1:
            sleep(20)
    return code, body


def run_checks(fetch: Fetch, now: datetime, sleep: Callable[[float], None] = time.sleep,
               token: str | None = None) -> tuple[list[Finding], set[str]]:
    """(what's wrong now, which checks could run). A check that couldn't run never resolves its incident."""
    found: list[Finding] = []
    ran: set[str] = set()

    code, _ = get(fetch, SITE, sleep)
    ran.add("site-down")
    if code != 200:
        found.append(Finding("site-down", "site", "major", "The site isn't loading",
                             f"illini-scheduler.github.io answers HTTP {code or 'nothing'}. We're looking into it."))

    code, body = get(fetch, SITE + "data/meta.json", sleep)
    meta: dict[str, Any] | None = None
    if code == 200:
        try:
            meta = json.loads(body)
        except ValueError:
            meta = None
    if isinstance(meta, dict):
        ran |= {"data-backup", "data-stale"}
        terms = meta.get("terms") or {}
        backup = [str((terms.get(t) or {}).get("label") or t) for t in (meta.get("current_term"), meta.get("next_term"))
                  if t in terms and (terms[t] or {}).get("source") != API_SOURCE]
        if backup:
            found.append(Finding(
                "data-backup", "data", "minor",
                "Restrictions and some professors are missing: check Course Explorer before registering",
                f"{' and '.join(backup)} sections came from the backup copy of Course Explorer, which has no section "
                "notes, so restrictions aren't shown, and some courses have no professors. Check Course Explorer "
                "before registering. The next nightly read, between 3am and 7am Central, should bring them back."))
        built = parse_time(meta.get("built_at"))
        if built and now - built > STALE:
            found.append(Finding("data-stale", "data", "minor", "Course data is out of date",
                                 f"The course data was last updated {built:%B} {built.day}. Sections and professors "
                                 "may have changed since: check Course Explorer before registering."))

    code, _ = get(fetch, API_HEALTH, sleep)
    ran.add("api-down")
    if code != 200:
        found.append(Finding("api-down", "api", "major", "The API and AI apps aren't answering",
                             f"The API answers HTTP {code or 'nothing'}, so AI apps can't read course data. The site "
                             "itself still works."))

    code, body = get(fetch, AUTH_SETTINGS, sleep, headers={"apikey": PUBLISHABLE_KEY})
    settings: dict[str, Any] | None = None
    if code == 200:
        try:
            settings = json.loads(body)
        except ValueError:
            settings = None
    if isinstance(settings, dict) and isinstance(settings.get("external"), dict):
        ran.add("auth-open")
        on = [k for k in AUTH_OFF if settings["external"].get(k)]
        if on:
            found.append(Finding("auth-open", "reviews", "minor", "A sign-in method the site doesn't use is on",
                                 f"Supabase Auth has {', '.join(on)} sign-in on; the site signs in only with Google "
                                 "and Microsoft. Turn it off in the dashboard (docs/BACKEND.md, Sign-in settings).",
                                 quiet=True))

    code, body = get(fetch, DEPLOYS, sleep, headers={"Authorization": f"Bearer {token}"} if token else {})
    if code == 200:
        try:
            runs = json.loads(body).get("workflow_runs") or []
        except (ValueError, AttributeError):
            runs = None
        if runs is not None:
            ran.add("deploys-failing")
            if runs and runs[0].get("conclusion") == "failure":
                found.append(Finding("deploys-failing", "site", "minor", "Site updates are paused",
                                     "The last deploy stopped at its checks, so the site keeps its previous version, "
                                     "which still works. Changes and new data wait until a deploy passes.", quiet=True))
    return found, ran


def reconcile(s: dict[str, Any], found: list[Finding], ran: set[str], now: datetime) -> tuple[list[str], list[str]]:
    """Open an incident for each new finding and resolve the check's own incidents that pass again: (opened, resolved).
    An incident someone opened by hand is the check's too when its `auto` names the check."""
    open_auto = {i["auto"]: i for i in s["incidents"] if i.get("auto") and not i["resolved_at"]}
    opened, resolved = [], []
    for f in found:
        if f.key in open_auto:
            continue
        iid, n = f"{now:%Y-%m-%d}-{f.key}", 2
        while any(i["id"] == iid for i in s["incidents"]):
            iid, n = f"{now:%Y-%m-%d}-{f.key}-{n}", n + 1
        open_incident(s, iid=iid, title=f.title, impact=f.impact, components=[f.component], text=f.text,
                      now=now, auto=f.key, quiet=f.quiet)
        opened.append(iid)
    keys = {f.key for f in found}
    for key, inc in open_auto.items():
        if key in ran and key not in keys:
            add_update(s, inc["id"], "resolved", RESOLVED.get(key, "Working again."), now)
            resolved.append(inc["id"])
    return opened, resolved


# The command line ---------------------------------------------------------------------------------------------------


def show(s: dict[str, Any]) -> str:
    lines = [f"Updated {s.get('updated_at')}"]
    if s.get("banner"):
        lines.append(f"Banner ({s['banner']['level']}): {s['banner']['text']}")
    live = [i for i in s["incidents"] if not i["resolved_at"]]
    lines.append(f"{len(live)} open incident(s)" if live else "No open incidents")
    for i in live:
        u = i["updates"][0]
        where = ", ".join(i["components"])
        lines.append(f"  {i['id']} [{i['impact']}, {where}] {i['title']}: {u['status']}, {u['text']}")
    return "\n".join(lines)


def main(argv: list[str] | None = None, now: datetime | None = None, fetch: Fetch = http, path: Path = FILE) -> int:
    p = argparse.ArgumentParser(prog="python -m tools.status", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("show")
    sub.add_parser("check")
    o = sub.add_parser("open")
    u = sub.add_parser("update")
    r = sub.add_parser("resolve")
    rep = sub.add_parser("report")
    b = sub.add_parser("banner")
    m = sub.add_parser("maintenance")
    for x in (o, u, r, rep, m):
        x.add_argument("--id", required=True)
    for x in (o, u, r, b, m):
        x.add_argument("--text", required=x is not b)
    o.add_argument("--title", required=True)
    o.add_argument("--impact", choices=IMPACTS, required=True)
    o.add_argument("--components", required=True, help="comma-separated component ids")
    o.add_argument("--quiet", action="store_true", help="on the status page only, not in the banner")
    u.add_argument("--status", choices=PHASES, required=True)
    r.add_argument("--report")
    rep.add_argument("--text", required=True)
    b.add_argument("--level", choices=LEVELS)
    b.add_argument("--until")
    b.add_argument("--clear", action="store_true")
    m.add_argument("--title", required=True)
    m.add_argument("--components", required=True)
    m.add_argument("--starts", required=True)
    m.add_argument("--ends", required=True)
    a = p.parse_args(argv)
    now = now or datetime.now(UTC)
    s = load(path)

    if a.cmd == "show":
        print(show(s))
        return 0
    if a.cmd == "check":
        found, ran = run_checks(fetch, now, token=os.environ.get("GITHUB_TOKEN"))
        opened, resolved = reconcile(s, found, ran, now)
        for iid in opened:
            print(f"opened {iid}")
        for iid in resolved:
            print(f"resolved {iid}")
        print(f"checked {', '.join(sorted(ran))}; {len(found)} problem(s)")
        if opened or resolved:
            save(s, now, path)
        return 0
    if a.cmd == "open":
        open_incident(s, iid=a.id, title=a.title, impact=a.impact, components=a.components.split(","), text=a.text,
                      now=now, quiet=a.quiet)
    elif a.cmd == "update":
        add_update(s, a.id, a.status, a.text, now)
    elif a.cmd == "resolve":
        inc = add_update(s, a.id, "resolved", a.text, now)
        if a.report:
            inc["report"] = a.report
    elif a.cmd == "report":
        find(s, a.id)["report"] = a.text
    elif a.cmd == "banner":
        if a.clear:
            s["banner"] = None
        elif not (a.level and a.text):
            p.error("banner needs --level and --text, or --clear")
        else:
            if a.until and not parse_time(a.until):
                p.error("--until must be an ISO time such as 2026-12-06T12:00:00Z")
            s["banner"] = {"level": a.level, "text": a.text, "until": a.until}
    elif a.cmd == "maintenance":
        if any(x["id"] == a.id for x in s["maintenance"]):
            raise SystemExit(f"Maintenance {a.id!r} already exists")
        s["maintenance"].append({"id": a.id, "title": a.title, "components": a.components.split(","),
                                 "starts_at": a.starts, "ends_at": a.ends, "text": a.text})
    save(s, now, path)
    print(show(s))
    return 0


if __name__ == "__main__":
    sys.exit(main())
