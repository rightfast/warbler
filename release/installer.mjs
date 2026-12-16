import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Resvg } from "@resvg/resvg-js";
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: "inherit" });
const bin = resolve(".local/dmg/bin");
run("python3", "-m", "venv", resolve(".local/dmg"));
run(
  bin + "/python",
  "-m",
  "pip",
  "install",
  "dmgbuild==1.6.7",
  "fonttools==4.59.1",
  "brotli==1.1.0",
);
run(bin + "/python", "release/art.py");
const files = [1, 2].map((scale) => {
  const file = resolve("dist/flight" + (scale === 2 ? "@2x" : "") + ".png");
  writeFileSync(
    file,
    new Resvg(readFileSync("dist/flight.svg"), {
      fitTo: { mode: "zoom", value: scale },
    })
      .render()
      .asPng(),
  );
  if (scale === 2)
    run("sips", "-s", "dpiWidth", "144", "-s", "dpiHeight", "144", file);
  return file;
});
const background = resolve("dist/flight.tiff");
run("tiffutil", "-cathidpicheck", ...files, "-out", background);
run(
  bin + "/dmgbuild",
  "-s",
  "release/installer.py",
  "-D",
  "app=" + process.argv[2],
  "-D",
  "background=" + background,
  "Warbler",
  process.argv[3],
);
