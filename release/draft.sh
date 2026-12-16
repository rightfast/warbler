#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p 'require("./package.json").version')
tag=v$version
sha=$(git rev-parse "refs/tags/$tag^{commit}")
[[ "$sha" == "$(git rev-parse HEAD)" && -z "$(git status --porcelain)" ]]
[[ "$(gh api "repos/rightfast/warbler/commits/$tag" --jq .sha)" == "$sha" ]]
cd .local/warbler-beta
assets=()
for suffix in linux-x64.tar.gz mac-arm64.dmg; do
  file=warbler-$version-$suffix
  node --input-type=module - "$file" "$sha" <<'JS'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const [file,sha]=process.argv.slice(2)
const meta=JSON.parse(fs.readFileSync(file+'.json'))
assert.equal(meta.name,file)
assert.equal(meta.source,sha)
assert.equal(meta.preview,false)
assert.equal(meta.notarized,file.endsWith('.dmg'))
assert.match(meta.sha256,/^[a-f0-9]{64}$/)
assert.equal(fs.readFileSync(file+'.sha256','utf8'),meta.sha256+'  '+file+'\n')
JS
  shasum -a 256 -c "$file.sha256"
  assets+=("$file" "$file.sha256" "$file.json")
done
gh release create "$tag" "${assets[@]}" --repo rightfast/warbler --verify-tag --draft --title "Warbler $version" --generate-notes
