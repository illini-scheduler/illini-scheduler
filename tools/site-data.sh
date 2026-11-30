#!/usr/bin/env bash
# The site's data, ready-made: illini-scheduler/data's nightly run publishes its checked export as the one commit on its
# `site-data` branch (#337). This puts that export in web/public/data/, replacing what's there. `make site-data` runs it;
# pages.yml and ci.yml's browser tests build from it. SITE_DATA_REPO points at another copy.
set -euo pipefail
REPO=${SITE_DATA_REPO:-https://github.com/illini-scheduler/data.git}
OUT=web/public/data
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git clone -q --depth 1 --single-branch -b site-data "$REPO" "$tmp/d"
rm -rf "$tmp/d/.git"
[ -f "$tmp/d/meta.json" ] || { echo "The site-data branch has no meta.json" >&2; exit 1; }
rm -rf "$OUT"
mkdir -p "$(dirname "$OUT")"
mv "$tmp/d" "$OUT"
echo "site-data built $(grep -o '"built_at": *"[^"]*"' "$OUT/meta.json" | head -1 | cut -d'"' -f4) -> $OUT ($(find "$OUT" -type f | wc -l) files)"
