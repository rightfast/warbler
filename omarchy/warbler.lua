local warbler = "^(Warbler|warbler|studio\\.rightfast\\.warbler)$"
o.window(warbler, { float = true, pin = true, border_size = 0, move = { "(monitor_w-window_w-18)", "44" } })
if hl.plugin and hl.plugin.hyprbars then
  hl.window_rule({ match = { class = warbler }, ["hyprbars:no_bar"] = true })
end
o.bind("CTRL + ALT + 1", "Warbler: last minute", "~/.local/bin/warbler --clip=1")
o.bind("CTRL + ALT + 2", "Warbler: last two minutes", "~/.local/bin/warbler --clip=2")
o.bind("CTRL + ALT + 5", "Warbler: last five minutes", "~/.local/bin/warbler --clip=5")
o.bind("CTRL + ALT + S", "Warbler: select lines", "~/.local/bin/warbler --clip=s")
