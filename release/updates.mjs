import { createHash, sign, verify } from "node:crypto";
import {
  readFileSync,
  writeFileSync,
  createReadStream,
  statSync,
} from "node:fs";
import { homedir } from "node:os";
const { version } = JSON.parse(readFileSync("../../package.json"));
const assets = {};
for (const suffix of ["linux-x64.tar.gz", "mac-arm64.zip"]) {
  const file = "warbler-" + version + "-" + suffix;
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  const sha256 = hash.digest("hex");
  if (suffix.endsWith("zip")) {
    if (readFileSync(file + ".sha256", "utf8") !== sha256 + "  " + file + "\n")
      throw Error("Verify the Mac update ZIP checksum");
  }
  assets[suffix] = { sha256, size: statSync(file).size };
}
const payload = JSON.stringify({ version, assets });
const signature = sign(
  null,
  Buffer.from(payload),
  readFileSync(homedir() + "/.config/rightfast/warbler-update.pem"),
);
if (
  !verify(
    null,
    Buffer.from(payload),
    readFileSync("../../desktop/update.pub"),
    signature,
  )
)
  throw Error("Wrong update key");
writeFileSync(
  "updates.json",
  JSON.stringify({ payload, signature: signature.toString("base64") }),
);
