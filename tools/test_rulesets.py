"""The ruleset files, CODEOWNERS and the CI job names agree (CONTRIBUTING.md, Repository settings; #147)."""

import json
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
GITHUB_ACTIONS_APP = 15368


def ruleset(name: str) -> dict:
    return json.loads((ROOT / ".github" / "rulesets" / name).read_text(encoding="utf-8"))


def test_main_needs_a_pull_request_and_the_ci_checks_but_no_approval_and_lets_the_bots_through():
    main = ruleset("main.json")
    rules = {r["type"]: r.get("parameters", {}) for r in main["rules"]}
    assert {"deletion", "non_fast_forward", "pull_request", "required_status_checks"} <= set(rules)
    review = rules["pull_request"]
    assert review["required_approving_review_count"] == 0  # D91.4: a review is welcome, not required
    checks = {c["context"] for c in rules["required_status_checks"]["required_status_checks"]}
    jobs = set(yaml.safe_load((ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8"))["jobs"])
    # a renamed CI job would block every merge; gate (/no-checks-pr) only decides whether test and e2e run
    assert checks == jobs - {"gate"} == {"test", "versions", "e2e"}
    # GitHub Actions can't be a bypass actor in an organization (D89): the workflows that write to main or make tags
    # use deploy keys instead, status.yml's STATUS_DEPLOY_KEY (D140) and release.yml's RELEASE_DEPLOY_KEY (D145)
    deploy_key = {"actor_id": None, "actor_type": "DeployKey", "bypass_mode": "always"}
    for name in ("main.json", "version-tags.json"):
        actors = ruleset(name)["bypass_actors"]
        assert deploy_key in actors
        assert all(a["actor_id"] != GITHUB_ACTIONS_APP for a in actors)


def test_v_tags_cant_be_made_moved_or_deleted_but_by_the_bypass_list():
    tags = ruleset("version-tags.json")
    assert tags["target"] == "tag" and tags["conditions"]["ref_name"]["include"] == ["refs/tags/v*"]
    assert {r["type"] for r in tags["rules"]} == {"creation", "update", "deletion", "non_fast_forward"}


def test_release_yml_pushes_tags_only_from_the_job_with_the_key():
    jobs = yaml.safe_load((ROOT / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8"))["jobs"]
    assert jobs["tag"]["environment"] == "release"
    with_key = [j for j, job in jobs.items() if "RELEASE_DEPLOY_KEY" in json.dumps(job)]
    assert with_key == ["tag"]  # the package job installs npm packages, so it never sees the key
    assert not any("npm" in json.dumps(step) for step in jobs["tag"]["steps"])


def test_no_job_with_a_secret_installs_packages():
    # npm ci, npm install, npx and pip install run code from hundreds of packages; a job that holds a deploy or
    # publish secret takes what another job built instead (#476, D151.5). The workflow's own GITHUB_TOKEN isn't counted.
    for f in sorted((ROOT / ".github" / "workflows").glob("*.yml")):
        for name, job in yaml.safe_load(f.read_text(encoding="utf-8"))["jobs"].items():
            secrets = set(re.findall(r"secrets\.([A-Z_]+)", json.dumps(job))) - {"GITHUB_TOKEN"}
            runs = [s.get("run", "") for s in job.get("steps", [])]
            installs = [r for r in runs if re.search(r"\bnpm (ci|install|i)\b|\bnpx\b|pip install", r)]
            assert not (secrets and installs), f"{f.name} {name} holds {sorted(secrets)} and installs packages"


def test_codeowners_paths_exist_and_name_people():
    lines = [x.split() for x in (ROOT / ".github" / "CODEOWNERS").read_text(encoding="utf-8").splitlines()
             if x.strip() and not x.startswith("#")]
    assert lines[0][0] == "*"
    for path, *owners in lines:
        assert owners and all(re.fullmatch(r"@[A-Za-z0-9-]+", o) for o in owners), path
        assert path == "*" or (ROOT / path.strip("/")).exists(), path


# Everyone who could use /no-checks-pr when the list was locked (2026-11-27, DECISIONS D72).
# Nobody new gets the commands: adding a name to .github/pr-command-users.txt fails this test.
COMMAND_USERS = {"kamransingri", "ishaanmanoor", "smyans", "nityagehlot", "mc-git-lab"}


def test_the_skip_checks_list_is_locked_to_the_contributors_and_the_owners_review_it():
    """/no-checks-pr (tools/pr-command.sh) read .github/pr-command-users.txt from main."""
    lines = (ROOT / ".github" / "pr-command-users.txt").read_text(encoding="utf-8").splitlines()
    users = {line.split("#")[0].strip().lower() for line in lines} - {""}
    assert users == COMMAND_USERS  # locked: no one added, no one renamed
    owners = [line.split() for line in (ROOT / ".github" / "CODEOWNERS").read_text(encoding="utf-8").splitlines()
              if line.strip() and not line.startswith("#")]
    assert ["/.github/", "@kamransingri", "@ishaanmanoor"] in owners  # a change to the list needs their review
    script = (ROOT / "tools" / "pr-command.sh").read_text(encoding="utf-8")
    ci = (ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
    assert "pr-command-users.txt" in script and "pr-command-users.txt" in ci
