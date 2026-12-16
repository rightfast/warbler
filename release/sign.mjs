import { sign } from "@electron/osx-sign";
import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";
const [kind, path] = process.argv.slice(2);
const identity = process.env.WARBLER_IDENTITY;
if (
  process.platform !== "darwin" ||
  !/^Developer ID Application: .+ \([A-Z0-9]{10}\)$/.test(identity ?? "")
)
  throw Error(
    "Set WARBLER_IDENTITY to your full Developer ID Application identity on Mac",
  );
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: "inherit" });
if (kind === "app") {
  await sign({
    app: path,
    identity,
    platform: "darwin",
    type: "distribution",
    preAutoEntitlements: false,
    preEmbedProvisioningProfile: false,
    optionsForFile(file) {
      const main = file === path;
      return {
        hardenedRuntime: true,
        entitlements: [
          ...(main || file.endsWith("(Renderer).app")
            ? ["com.apple.security.cs.allow-jit"]
            : []),
          ...(main ? ["com.apple.security.device.audio-input"] : []),
        ],
      };
    },
  });
  for (const file of [
    path,
    ...["audiotee", "warbler-listener", "whisper-cli"].map((n) =>
      join(path, "Contents/Resources", n),
    ),
  ]) {
    run("codesign", "--verify", "--strict", "--deep", file);
    const info = spawnSync("codesign", ["-dv", "--verbose=4", file], {
      encoding: "utf8",
    }).stderr;
    if (
      !info.includes("Authority=" + identity + "\n") ||
      !info.includes("Timestamp=") ||
      !info.includes("runtime")
    )
      throw Error(
        "Missing Developer ID, secure timestamp or hardened runtime on " + file,
      );
  }
} else if (kind === "dmg") {
  run("codesign", "--force", "--sign", identity, "--timestamp", path);
  run("codesign", "--verify", "--strict", path);
  run(
    "xcrun",
    "notarytool",
    "submit",
    path,
    "--keychain-profile",
    "warbler-notary",
    "--wait",
    "--timeout",
    "30m",
  );
  run("xcrun", "stapler", "staple", path);
  run("xcrun", "stapler", "validate", path);
  run(
    "spctl",
    "--assess",
    "--type",
    "open",
    "--context",
    "context:primary-signature",
    "--verbose=4",
    path,
  );
} else throw Error("Expected app or dmg");
