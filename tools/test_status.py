import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from tools import status as st

NOW = datetime(2026, 12, 6, 15, 0, tzinfo=UTC)
GOOD_META: dict[str, Any] = {"built_at": "2026-12-06T09:40:00+00:00", "current_term": "2026-fa", "next_term": "2027-sp",
             "terms": {"2026-fa": {"label": "Fall 2026", "source": "cis-api"},
                       "2027-sp": {"label": "Spring 2027", "source": "cis-api"}}}


GOOD_AUTH: dict[str, Any] = {"external": {"email": False, "phone": False, "anonymous_users": False, "google": True},
                              "disable_signup": False}


def fake(meta=GOOD_META, site=200, api=200, deploy="success", auth=GOOD_AUTH):
    def fetch(url, headers):
        if url == st.SITE:
            return site, b"<html>"
        if url.endswith("data/meta.json"):
            return (200, json.dumps(meta).encode()) if site == 200 else (site, b"")
        if url == st.API_HEALTH:
            return api, b"ok"
        if url == st.AUTH_SETTINGS:
            assert headers == {"apikey": st.PUBLISHABLE_KEY}
            return (200, json.dumps(auth).encode()) if auth is not None else (500, b"")
        if url == st.DEPLOYS:
            return 200, json.dumps({"workflow_runs": [{"conclusion": deploy}]}).encode()
        raise AssertionError(url)
    return fetch


def empty():
    return {"version": 1, "updated_at": "2026-12-01T00:00:00Z", "banner": None, "maintenance": [], "incidents": [],
            "components": [{"id": c, "name": c} for c in ("site", "data", "api", "reviews")]}


def check(s, **kw):
    found, ran = st.run_checks(fake(**kw), NOW, sleep=lambda _: None)
    return st.reconcile(s, found, ran, NOW)


def test_the_committed_status_file_is_valid():
    assert st.problems(st.load()) == []


def test_all_well_opens_nothing():
    s = empty()
    assert check(s) == ([], [])
    assert s["incidents"] == []


def test_backup_data_opens_one_incident_naming_the_terms_and_resolves_it_when_the_api_data_is_back():
    s = empty()
    spring = {"label": "Spring 2027", "source": "wade-course-catalog"}
    meta = {**GOOD_META, "terms": {**GOOD_META["terms"], "2027-sp": spring}}
    assert check(s, meta=meta) == (["2026-12-06-data-backup"], [])
    inc = s["incidents"][0]
    assert (inc["auto"], inc["components"], inc["impact"]) == ("data-backup", ["data"], "minor")
    assert inc["resolved_at"] is None
    assert inc["updates"][0]["text"].startswith("Spring 2027 sections came from the backup copy")
    assert check(s, meta=meta) == ([], [])  # still wrong: no second incident, no new update
    assert len(inc["updates"]) == 1
    assert check(s) == ([], ["2026-12-06-data-backup"])
    assert inc["resolved_at"] == "2026-12-06T15:00:00Z"
    assert [u["status"] for u in inc["updates"]] == ["resolved", "investigating"]
    assert "by" not in inc["updates"][0]  # updates aren't signed (D126.1)


def test_an_incident_opened_by_hand_is_the_checks_when_auto_names_it():
    s = empty()
    st.open_incident(s, iid="mine", title="Data", impact="minor", components=["data"], text="Looking", now=NOW,
                     auto="data-backup")
    assert check(s) == ([], ["mine"])


def test_a_check_that_could_not_run_never_resolves():
    s = empty()
    st.open_incident(s, iid="x", title="Data", impact="minor", components=["data"], text="t", now=NOW,
                     auto="data-backup")
    # the site is down, so meta.json can't be read: the data incident stays open and the site one opens
    opened, resolved = check(s, site=503)
    assert (opened, resolved) == (["2026-12-06-site-down"], [])
    assert s["incidents"][0]["impact"] == "major"


def test_stale_data_api_down_and_failing_deploys():
    s = empty()
    meta = {**GOOD_META, "built_at": (NOW - timedelta(hours=60)).isoformat()}
    opened, _ = check(s, meta=meta, api=500, deploy="failure")
    assert sorted(opened) == ["2026-12-06-api-down", "2026-12-06-data-stale", "2026-12-06-deploys-failing"]
    deploys = st.find(s, "2026-12-06-deploys-failing")
    assert deploys["quiet"] is True  # on the status page, not in the banner
    assert "December 4" in st.find(s, "2026-12-06-data-stale")["updates"][0]["text"]


def test_a_blip_is_asked_again_before_it_counts():
    calls = []

    def flaky(url, headers):
        calls.append(url)
        return (503, b"") if calls.count(url) == 1 else (200, b"ok")
    code, _ = st.get(flaky, "u", sleep=lambda _: None)
    assert (code, len(calls)) == (200, 2)


def test_the_command_line_writes_a_timeline(tmp_path: Path):
    p = tmp_path / "status.json"
    p.write_text(json.dumps(empty()), encoding="utf-8")
    run = lambda *a: st.main(list(a), now=NOW, path=p)  # noqa: E731
    run("open", "--id", "outage", "--title", "Search is down", "--impact", "major", "--components", "site",
        "--text", "Looking into it")
    run("update", "--id", "outage", "--status", "identified", "--text", "A bad deploy")
    run("resolve", "--id", "outage", "--text", "Fixed", "--report", "What happened")
    run("banner", "--level", "maintenance", "--text", "Down for 10 minutes at 9pm", "--until", "2026-12-07T04:00:00Z")
    s = json.loads(p.read_text(encoding="utf-8"))
    inc = s["incidents"][0]
    assert [u["status"] for u in inc["updates"]] == ["resolved", "identified", "investigating"]
    assert inc["report"] == "What happened"
    assert inc["resolved_at"] == s["updated_at"] == "2026-12-06T15:00:00Z"
    assert s["banner"]["level"] == "maintenance"
    run("banner", "--clear")
    assert json.loads(p.read_text(encoding="utf-8"))["banner"] is None


def test_bad_input_is_refused_before_anything_is_written(tmp_path: Path):
    p = tmp_path / "status.json"
    p.write_text(json.dumps(empty()), encoding="utf-8")
    with pytest.raises(SystemExit):
        st.main(["open", "--id", "x", "--title", "T", "--impact", "minor", "--components", "nope", "--text", "t"],
                now=NOW, path=p)
    with pytest.raises(SystemExit):
        st.main(["update", "--id", "missing", "--status", "monitoring", "--text", "t"], now=NOW, path=p)
    assert json.loads(p.read_text(encoding="utf-8")) == empty()


@pytest.mark.parametrize("setting", st.AUTH_OFF)
def test_a_sign_in_method_the_site_doesnt_use_opens_a_quiet_incident_and_resolves_when_off(setting):
    s = empty()
    auth = {**GOOD_AUTH, "external": {**GOOD_AUTH["external"], setting: True}}
    assert check(s, auth=auth) == (["2026-12-06-auth-open"], [])
    inc = s["incidents"][0]
    assert (inc["auto"], inc["components"], inc["quiet"]) == ("auth-open", ["reviews"], True)
    assert setting in inc["updates"][0]["text"]
    assert check(s, auth=None) == ([], [])  # couldn't read the settings: it stays open
    assert check(s) == ([], ["2026-12-06-auth-open"])
