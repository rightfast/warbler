# Stage a full tree beside its destination so a failed copy leaves the app intact.
replace_warbler_tree() (
  set -eu
  local src=$1 dest=$2 stage
  [[ -d "$src" && ! -L "$dest" ]] || exit 1
  stage=$(mktemp -d "$(dirname "$dest")/.warbler-XXXXXXXX")
  trap 'rm -rf -- "$stage"' EXIT
  cp -a -- "$src/." "$stage/"
  if [[ -d "$dest" ]]; then
    mv --exchange -T -- "$stage" "$dest"
  else
    mv -T -- "$stage" "$dest"
  fi
)
