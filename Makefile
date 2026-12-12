# Illini Scheduler — top-level tasks. The data comes ready-made from illini-scheduler/data (#339); only the repo tools
# (tools/: versions, quick tests, ruleset checks) are Python, and `make test` and `make build` don't need them.
PY ?= python3

.PHONY: help data site-data test test-quick test-web test-mcp test-api test-tools lint lint-tools typecheck dev build e2e serve clean version release

help:
	@echo "make data        - download the nightly export from illini-scheduler/data into web/public/data"
	@echo "make test        - vitest (web and the MCP server in mcp/)"
	@echo "make test-quick  - only the unit tests for what changed since origin/main"
	@echo "make test-api    - the HTTP API in api/: type-check and vitest (docs/BACKEND.md)"
	@echo "make test-tools  - pytest for the repo tools in tools/ (Python)"
	@echo "make lint        - eslint + tsc"
	@echo "make lint-tools  - ruff + mypy for tools/ (Python)"
	@echo "make dev         - Next.js dev server on :3000"
	@echo "make build       - static export to web/out"
	@echo "make e2e         - Playwright tests against the static build"
	@echo "make version     - check the version files agree and CHANGELOG.md covers the version"
	@echo "make release V=minor - next version (major|minor|patch|X.Y.Z-beta.N) in every file + CHANGELOG"

# The checked nightly export from illini-scheduler/data's site-data branch: what the deploy builds from (#337)
data site-data:
	bash tools/site-data.sh

test: test-web test-mcp

test-quick:
	$(PY) -m tools.quick_test

test-web:
	cd web && npm test --silent

test-mcp:
	cd mcp && npm test --silent

# Not part of `make test`: api/ has its own dependencies and CI job (.github/workflows/api.yml)
test-api:
	cd api && npm run typecheck --silent && npm test --silent

test-tools:
	$(PY) -m pytest -q

lint: typecheck
	cd web && npm run lint --silent
	web/node_modules/.bin/knip --no-progress # unused files and exports in web/, mcp/ and api/ (knip.json)

lint-tools:
	ruff check tools
	mypy

typecheck:
	cd web && npx tsc --noEmit
	cd mcp && npx tsc --noEmit

dev:
	cd web && npm run dev

build:
	cd web && npm run build

e2e:
	cd web && npm run e2e

version:
	$(PY) -m tools.release check

release:
	@test -n "$(V)" || { echo "usage: make release V=major|minor|patch|X.Y.Z[-beta.N]"; exit 1; }
	$(PY) -m tools.release bump $(V)

serve:
	cd web && npx serve out -l 4173

clean:
	rm -rf web/out web/.next web/public/data
