#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/replace.sh"
backup=${1:?Pass the restore directory printed by install.sh}
[[ -x "$backup/Warbler/Warbler" && -f "$backup/rightfast.warbler/.rightfast" && -x "$backup/warbler" && -f "$backup/warbler.lua" ]]
[[ -f "$HOME/.config/omarchy/plugins/rightfast.warbler/.rightfast" && -x "$HOME/.local/share/rightfast/Warbler/Warbler" ]] || { echo "No managed Warbler installation found."; exit 1; }
if pgrep -x Warbler >/dev/null; then echo "Close Warbler before restoring."; exit 1; fi
replace_warbler_tree "$backup/Warbler" "$HOME/.local/share/rightfast/Warbler"
replace_warbler_tree "$backup/rightfast.warbler" "$HOME/.config/omarchy/plugins/rightfast.warbler"
cp "$backup/warbler.lua" "$HOME/.config/hypr/"
cp "$backup/warbler" "$HOME/.local/bin/"
hyprctl reload
test -z "$(hyprctl configerrors)"
