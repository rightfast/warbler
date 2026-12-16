import { execFileSync } from "node:child_process";
import "./icon.mjs";
import { homedir } from "node:os";
import { packager } from "@electron/packager";
import { createRequire } from "node:module";
import { join, resolve, dirname } from "node:path";
import {
  readFileSync,
  copyFileSync,
  writeFileSync,
  existsSync,
  chmodSync,
} from "node:fs";
const local = resolve(".local/warbler");
const platform = process.argv[2] || process.platform;
const mac = platform === "darwin";
if (!["darwin", "linux"].includes(platform))
  throw Error("Choose darwin or linux");
const arch = process.argv[3] || process.arch;
if (platform !== process.platform || arch !== process.arch)
  throw Error("Build on native hardware");
const dir = resolve("dist/panel");
for (const name of [
  "records.cjs",
  "vault.cjs",
  "plan.cjs",
  "connections.cjs",
  "scribe.cjs",
  "t3.cjs",
  "reply.json",
  "listener.cjs",
  "recheck.cjs",
  "engine.cjs",
  "main.cjs",
  "update.cjs",
  "update.pub",
  "mic.js",
  "preload.cjs",
])
  copyFileSync("desktop/" + name, join(dir, name));
writeFileSync(
  join(dir, "package.json"),
  JSON.stringify({
    name: "warbler",
    productName: "Warbler",
    version: createRequire(import.meta.url)("../package.json").version,
    main: "main.cjs",
  }),
);
for (const name of ["jose", "ws"]) {
  const root = resolve("node_modules", name);
  (await import("node:fs")).cpSync(root, join(dir, "node_modules", name), {
    recursive: true,
    dereference: true,
  });
}
const notices = [
  ["Warbler", "LICENSE"],
  ["Warbler notices", "NOTICE"],
  ["OpenAI Whisper", "release/Whisper.txt"],
  ["whisper.cpp", join(local, "whisper.cpp-1.8.3/LICENSE")],
  ["React and React DOM", "node_modules/react/LICENSE"],
  ...[
    "@fontsource-variable/dm-sans",
    "@fontsource-variable/fraunces",
    "@fontsource/dm-mono",
  ].map((name) => [name, "node_modules/" + name + "/LICENSE"]),
  ...(mac ? [["AudioTee", "release/AudioTee.txt"]] : []),
];
const credits = resolve("dist/Third-party notices.txt");
writeFileSync(
  credits,
  notices
    .map(([name, file]) => name + "\n" + readFileSync(file, "utf8"))
    .join("\n\n"),
);
const resources = [
  credits,
  join(local, "ggml-base.en-q5_1.bin"),
  join(local, "ggml-small.en-q5_1.bin"),
];
if (platform === process.platform && arch === process.arch) {
  resources.push(
    join(local, "build/bin/warbler-listener"),
    join(local, "build/bin/whisper-cli"),
    join(local, "whisper.cpp-1.8.3/LICENSE"),
  );
} else if (!mac) throw Error("Build Linux on the target system");
if (mac) {
  const tee = resolve(
    dirname(createRequire(import.meta.url).resolve("audiotee")),
    "../bin/audiotee",
  );
  // Remove upstream debug paths from a private copy before signing.
  const helper = resolve("dist/audiotee");
  copyFileSync(tee, helper);
  chmodSync(helper, 0o755);
  execFileSync("strip", ["-S", helper]);
  execFileSync("codesign", ["--force", "--sign", "-", helper]);
  execFileSync(helper, ["--help"], { timeout: 10000 });
  resources.push(helper);
}
for (const file of resources)
  if (!existsSync(file))
    throw Error("Missing " + file + " — run bash desktop/prepare.sh");
for (const binary of ["warbler-listener", "whisper-cli"]) {
  const content = readFileSync(join(local, "build/bin", binary));
  if (
    [homedir(), local].some(
      (path) => path.length > 1 && content.includes(path + "/"),
    )
  )
    throw Error("Local path in " + binary + " — rerun bash desktop/prepare.sh");
}
const paths = await packager({
  dir,
  name: "Warbler",
  appBundleId: "studio.rightfast.warbler",
  electronVersion: "45.7.0",
  platform,
  arch,
  prune: false,
  overwrite: true,
  asar: false,
  out: join(local, "releases"),
  extraResource: resources,
  icon: mac ? resolve("dist/warbler.icns") : undefined,
  extendInfo: {
    LSMinimumSystemVersion: "14.2",
    NSMicrophoneUsageDescription:
      "Transcribe your own voice during calls you start.",
    NSAudioCaptureUsageDescription:
      "Transcribe the people you hear on the call.",
  },
  osxSign: false,
});
for (const p of paths) {
  if (mac) chmodSync(join(p, "Warbler.app/Contents/Resources/audiotee"), 0o755);
  if (mac && process.platform === "darwin")
    execFileSync("codesign", [
      "--force",
      "--deep",
      "--sign",
      "-",
      join(p, "Warbler.app"),
    ]);
  console.log(p);
}
