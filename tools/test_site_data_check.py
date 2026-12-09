import json
import os
from pathlib import Path

import pytest

from tools import site_data_check as sd

FEED = '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>CS 124</title></channel></rss>'


def export(root: Path) -> Path:
    """A small export shaped like the real one."""
    (root / "course" / "CS").mkdir(parents=True)
    (root / "degrees").mkdir()
    (root / "feeds" / "CS").mkdir(parents=True)
    (root / "meta.json").write_text(json.dumps({"built_at": "2026-12-08T05:00:00+00:00"}), encoding="utf-8")
    (root / "search.json").write_text("[]", encoding="utf-8")
    (root / "course" / "CS" / "124.json").write_text('{"subject": "CS"}', encoding="utf-8")
    (root / "degrees" / "computer-science-bs.json").write_text("{}", encoding="utf-8")
    (root / "feeds" / "CS" / "124.xml").write_text(FEED, encoding="utf-8")
    return root


def check(root: Path) -> list[str]:
    return sd.check(
        root, expected_files=5, expected_bytes=sum(p.stat().st_size for p in root.rglob("*") if p.is_file())
    )


def test_a_good_export_passes(tmp_path: Path) -> None:
    assert check(export(tmp_path)) == []


@pytest.mark.parametrize(
    ("path", "text", "why"),
    [
        ("index.html", "<script>alert(1)</script>", "not a file the site serves"),
        ("course/CS/124.html", "<p>", "not a file the site serves"),
        ("feeds/CS/124.json", "{}", "not a file the site serves"),
        ("course/CS/125.json", "{not json", "isn't JSON"),
        ("feeds/CS/125.xml", '<html xmlns="http://www.w3.org/1999/xhtml"><script>alert(1)</script></html>', "XHTML"),
        ("feeds/CS/126.xml", '<svg xmlns="http://www.w3.org/2000/svg"/>', "XHTML, SVG"),
        ("feeds/CS/127.xml", '<?xml-stylesheet href="x.xsl"?><rss/>', "xml-stylesheet"),
        ("feeds/CS/128.xml", '<!DOCTYPE rss [<!ENTITY a "aaaa">]><rss>&a;</rss>', "<!DOCTYPE"),
        ("feeds/CS/129.xml", "<channel/>", "not <rss>"),
        ("feeds/CS/130.xml", "<rss><script/></rss>", "<script>"),
        (
            "feeds/CS/131.xml",
            '<rss><x:img xmlns:x="http://www.w3.org/1999/&#120;html" src="a" onerror="alert(1)"/></rss>',
            "namespaced element",
        ),
        (
            "feeds/CS/132.xml",
            '<rss><a xmlns:l="http://www.w3.org/1999/xlink" l:href="javascript:alert(1)"/></rss>',
            "namespaced",
        ),
        ("feeds/CS/133.xml", '<rss><channel onload="alert(1)"/></rss>', "event attribute"),
        (".hidden.json", "{}", "not a file the site serves"),
    ],
)
def test_each_bad_file_fails_and_is_named(tmp_path: Path, path: str, text: str, why: str) -> None:
    root = export(tmp_path)
    (root / path).write_text(text, encoding="utf-8")
    problems = check(root)
    assert any(p.startswith(f"{path}:") and why in p for p in problems), problems


def test_a_symlink_fails(tmp_path: Path) -> None:
    root = export(tmp_path / "d")
    (tmp_path / "secret.json").write_text("{}", encoding="utf-8")
    try:
        os.symlink(tmp_path / "secret.json", root / "linked.json")
    except OSError:
        pytest.skip("this system can't make symlinks")
    assert any(p.startswith("linked.json: a symlink") for p in check(root))


@pytest.mark.skipif(os.name == "nt", reason="Windows has no executable bit")
def test_an_executable_fails(tmp_path: Path) -> None:
    root = export(tmp_path)
    (root / "search.json").chmod(0o755)
    assert any(p.startswith("search.json: executable") for p in check(root))


def test_a_flood_or_an_empty_export_fails(tmp_path: Path) -> None:
    root = export(tmp_path)
    assert any("more than 20% from" in p for p in sd.check(root, expected_files=100, expected_bytes=10_000))
    for i in range(3):
        (root / "course" / "CS" / f"{200 + i}.json").write_text("{}", encoding="utf-8")
    assert any(p.startswith("8 files") for p in sd.check(root, expected_files=5, expected_bytes=1))


def test_no_meta_fails(tmp_path: Path) -> None:
    root = export(tmp_path)
    (root / "meta.json").unlink()
    assert "meta.json: missing" in check(root)


REAL = Path(__file__).resolve().parent.parent / "web" / "public" / "data"


@pytest.mark.skipif(not (REAL / "meta.json").is_file(), reason="no export here: make data")
def test_the_real_export_passes() -> None:
    assert sd.check(REAL) == []
