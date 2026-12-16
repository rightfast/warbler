#!/usr/bin/env bash
# Exercise a private Omarchy upgrade without touching the real shell or profile.
set -euo pipefail
cd "$(dirname "$0")/.."
sandbox=$(mktemp -d)
trap 'rm -rf -- "$sandbox"' EXIT
export HOME="$sandbox/home" PATH="$sandbox/bin:$PATH"
mkdir -p "$sandbox/bin" "$sandbox/package/Warbler" "$HOME/.config/hypr"
touch "$HOME/.config/hypr/bindings.lua"
cp -a omarchy "$sandbox/package/"
for cmd in hyprctl omarchy luac parec pgrep; do
  printf '#!/bin/sh\nexit 0\n' > "$sandbox/bin/$cmd"
  chmod +x "$sandbox/bin/$cmd"
done
printf '#!/bin/sh\nexit 1\n' > "$sandbox/bin/pgrep"
cd "$sandbox/package"
touch Warbler/Warbler Warbler/old-model
chmod +x Warbler/Warbler
bash omarchy/install.sh
rm Warbler/old-model
touch Warbler/new-model
bash omarchy/install.sh
dest="$HOME/.local/share/rightfast/Warbler"
diff -qr Warbler "$dest"
backup=("$HOME"/.local/state/warbler/restore-*)
bash omarchy/rollback.sh "${backup[0]}"
diff -qr "${backup[0]}/Warbler" "$dest"
diff -qr "${backup[0]}/rightfast.warbler" "$HOME/.config/omarchy/plugins/rightfast.warbler"
[[ -e "$dest/old-model" && ! -e "$dest/new-model" ]]
echo "Clean upgrade and rollback passed."
