"""dependabot-merge.yml merges only minor and patch updates of one package (#609, DECISIONS D184)."""

import os
import subprocess
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parent.parent
CASES = {
    "Bump hono from 4.13.22 to 4.13.28 in /api": True,
    "Bump cross-spawn from 7.0.6 to 7.1.2 in /mcp": True,
    "build(deps): bump lxml from 6.1.0 to 6.2.0": True,
    "Bump foo from 0.3.1 to 0.3.2 in /web": True,
    "Bump foo from 0.3.1 to 0.4.0 in /web": False,
    "Bump next from 15.5.29 to 16.4.6 in /web": False,
    "Bump the minor-and-patch group with 4 updates": False,
    "Bump foo from 1.2.0 to 1.2.1 in the minor-and-patch group": False,
    "Update pandas requirement from >=2 to >=3.1.1": False,
    "Bump hono and foo in /api": False,
}


@pytest.mark.skipif(os.name == "nt", reason="needs the runner's bash")
@pytest.mark.parametrize("title,merges", CASES.items())
def test_only_minor_and_patch_updates_of_one_package_merge(title: str, merges: bool):
    job = yaml.safe_load((ROOT / ".github/workflows/dependabot-merge.yml").read_text(encoding="utf-8"))["jobs"]["merge"]
    # gh is replaced: it prints its arguments, and says the pull request is merged
    stub = 'gh() { if [ "$2" = view ]; then echo MERGED; else echo "gh $*"; fi; }\n'
    env = {**os.environ, "TITLE": title, "PR": "1"}
    script = stub + job["steps"][0]["run"]
    out = subprocess.run(["bash", "-ec", script], env=env, capture_output=True, text=True, check=True).stdout
    assert ("gh pr merge 1 --auto --merge" in out) == merges
    assert ("gh workflow run api.yml" in out) == merges
