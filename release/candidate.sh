#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p 'require("./package.json").version')
export GITHUB_REF="refs/tags/v$version" GITHUB_SHA="$(git rev-parse HEAD)" WARBLER_RELEASE=1
bun install --frozen-lockfile
bun run package
