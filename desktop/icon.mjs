import { Resvg } from "@resvg/resvg-js";
import { readFileSync, writeFileSync } from "node:fs";
const bird = readFileSync("src/bird.svg", "utf8")
  .replace(/<g class="letter".*?<\/g>/, "")
  .replace(
    /<svg [^>]+>/,
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-7 -50 354 354" width="1024" height="1024" fill="none" stroke="#183937" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><rect x="-7" y="-50" width="354" height="354" rx="80" fill="#c8e1d4" stroke="none"/>',
  );
function block(type, data) {
  const head = Buffer.alloc(8);
  head.write(type);
  head.writeUInt32BE(8 + data.length, 4);
  return Buffer.concat([head, data]);
}
const images = [
  ["icp4", 16],
  ["icp5", 32],
  ["ic07", 128],
  ["ic08", 256],
  ["ic09", 512],
  ["ic10", 1024],
].map(([code, width]) => {
  const png = new Resvg(bird, { fitTo: { mode: "width", value: width } })
    .render()
    .asPng();
  if (width === 512) writeFileSync("dist/panel/warbler.png", png);
  return block(code, png);
});
writeFileSync("dist/warbler.icns", block("icns", Buffer.concat(images)));
