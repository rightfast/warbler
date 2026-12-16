#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
source ./replace.sh
plugin=rightfast.warbler
[[ "$(mv --help)" == *"--exchange"* ]] || { echo "Update GNU coreutils for directory exchange."; exit 1; }
app=../.local/warbler/releases/Warbler-linux-x64
if [[ -x ../Warbler/Warbler ]]; then app=../Warbler; fi
target="$HOME/.config/omarchy/plugins/$plugin"
bindings="$HOME/.config/hypr/bindings.lua"
launcher="$HOME/.local/bin/warbler"
rules="$HOME/.config/hypr/warbler.lua"
dest="$HOME/.local/share/rightfast/Warbler"
if [[ -f "$target/.rightfast" ]]; then
  [[ -x "$dest/Warbler" && ! -L "$dest" && ! -L "$target" ]] || { echo "Incomplete installation. Restore the last backup."; exit 1; }
  if pgrep -x Warbler >/dev/null; then echo "Close Warbler before upgrading."; exit 1; fi
  backup=$(mktemp -d "$HOME/.local/state/warbler/restore-XXXXXXXX")
  cp -a "$dest" "$target" "$rules" "$launcher" "$backup/"
  echo "Previous version saved in $backup"
fi
test -x "$app/Warbler" || { echo "Build the Linux desktop app first."; exit 1; }
command -v parec >/dev/null
omarchy plugin validate "$plugin"
luac -p warbler.lua
if [[ ! -f "$target/.rightfast" ]]; then
  for item in "$target" "$rules" "$launcher" "$dest"; do
    if [[ -e "$item" ]]; then echo "Already exists: $item"; exit 1; fi
  done
  if omarchy menu keybindings --print | grep -E '^CTRL ALT \+ (1|2|5|S) +'; then echo "Shortcut in use"; exit 1; fi
fi
mkdir -p "$HOME/.local/bin" "$HOME/.local/state/warbler" "$(dirname "$target")" "$(dirname "$dest")"
replace_warbler_tree "$app" "$dest"
replace_warbler_tree "$plugin" "$target"
touch "$target/.rightfast"
if [[ ! -e "$HOME/.local/state/warbler/status" ]]; then printf idle > "$HOME/.local/state/warbler/status"; fi
cat > "$launcher" <<'EOF'
#!/usr/bin/env bash
unset ELECTRON_RUN_AS_NODE
export WARBLER_OMARCHY=1
exec "$HOME/.local/share/rightfast/Warbler/Warbler" --class=Warbler "$@"
EOF
chmod +x "$launcher"
cp warbler.lua "$rules"
if ! grep -qF 'require("hypr.warbler")' "$bindings"; then
  cp "$bindings" "$HOME/.local/state/warbler/bindings.before-$(date +%s)"
  printf '\nrequire("hypr.warbler")\n' >> "$bindings"
fi
hyprctl reload
errors=$(hyprctl configerrors)
if [[ -n "$errors" ]]; then echo "$errors"; exit 1; fi
omarchy bar put "$plugin" --section right
