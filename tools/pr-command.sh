#!/usr/bin/env bash
# /no-checks-pr, commented on a pull request (.github/workflows/commands.yml, CONTRIBUTING.md): skip the slow checks
# (test, e2e) on this pull request by labelling it no-checks-pr and re-running its CI. The versions check still runs.
# (/no-checks-main, which merged without checks or a review, was removed on 2026-11-30, DECISIONS D89.)
#
# Only the people in .github/pr-command-users.txt (the contributors when it was locked) can use it, read from main so a
# pull request can't add anyone, and they also need write access. Never on pull requests from forks.
# Needs GH_TOKEN, GITHUB_REPOSITORY, PR (number), ACTOR (who commented) and BODY (the comment).
# DRY_RUN=1 reads everything but prints what it would change instead of changing it; with DRY_RUN, USERS_FILE can
# point at a local copy of the list to try a change to it.
set -euo pipefail

repo=$GITHUB_REPOSITORY
server=${GITHUB_SERVER_URL:-https://github.com}

run() {
  if [ -n "${DRY_RUN:-}" ]; then echo "would run: $*"; else "$@"; fi
}
say() {
  run gh pr comment "$PR" -R "$repo" --body "$1"
}

cmd=$(printf '%s\n' "$BODY" | head -n 1 | tr -d '\r' | awk '{print $1}')
case "$cmd" in
  /no-checks-pr) ;;
  /no-checks-main)
    say "\`/no-checks-main\` was removed (DECISIONS D89): pull requests merge once their checks pass and someone approves."
    exit 0
    ;;
  *) echo "Not a command: '$cmd'"; exit 0 ;;
esac

if [ -n "${DRY_RUN:-}" ] && [ -n "${USERS_FILE:-}" ]; then
  list=$(cat "$USERS_FILE")
else
  list=$(gh api "repos/$repo/contents/.github/pr-command-users.txt" -H "Accept: application/vnd.github.raw" 2>/dev/null || true)
fi
# shellcheck disable=SC2001 # strip comments from each line
users=$(sed 's/#.*//' <<<"$list" | tr -d ' \r' | grep . || true)
listed() { [ -n "$1" ] && grep -qixF -- "$1" <<<"$users"; }

if ! listed "$ACTOR"; then
  say "\`$cmd\` is only for the project's contributors in \`.github/pr-command-users.txt\`, so it was ignored."
  exit 1
fi
perm=$(gh api "repos/$repo/collaborators/$ACTOR/permission" --jq .permission 2>/dev/null || echo none)
case "$perm" in
  admin | maintain | write) ;;
  *) say "\`$cmd\` needs write access to this repository, and $ACTOR has \`$perm\`."; exit 1 ;;
esac

IFS=$'\t' read -r state cross branch sha author < <(gh pr view "$PR" -R "$repo" \
  --json state,isCrossRepository,headRefName,headRefOid,author \
  --jq '[.state, .isCrossRepository, .headRefName, .headRefOid, .author.login] | @tsv')
if [ "$state" != OPEN ]; then say "\`$cmd\` only works on an open pull request."; exit 1; fi
if [ "$cross" != false ]; then say "\`$cmd\` doesn't work on pull requests from forks."; exit 1; fi
files=$(gh pr view "$PR" -R "$repo" --json files --jq '.files[].path')
echo "$cmd by $ACTOR ($perm) on #$PR: $branch at $sha, $(grep -c . <<<"$files" || true) files"

run gh label create no-checks-pr -R "$repo" --color BFD4F2 --force \
  --description "CI skips test and e2e on this pull request (/no-checks-pr)"
run gh pr edit "$PR" -R "$repo" --add-label no-checks-pr
# Re-run this commit's CI: its gate job reads the label live, so test and e2e skip (a skipped job counts as passed).
for id in $(gh run list -R "$repo" --workflow ci.yml --commit "$sha" --limit 10 --json databaseId --jq '.[].databaseId'); do
  status=$(gh run view "$id" -R "$repo" --json status --jq .status)
  if [ "$status" != completed ]; then
    run gh run cancel "$id" -R "$repo"
    for _ in $(seq 1 36); do
      [ -n "${DRY_RUN:-}" ] && break
      [ "$(gh run view "$id" -R "$repo" --json status --jq .status)" = completed ] && break
      sleep 5
    done
  fi
  run gh run rerun "$id" -R "$repo"
done
say "Skipping \`test\` and \`e2e\` on this pull request (label \`no-checks-pr\`): its CI is re-running without them, and later pushes skip them too. \`versions\` still runs. Remove the label to bring them back from the next push."
