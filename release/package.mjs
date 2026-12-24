import { execFileSync } from "node:child_process";
import {
  readFileSync,
  createReadStream,
  mkdirSync,
  writeFileSync,
  cpSync,
  mkdtempSync,
  rmSync,
  rmdirSync,
  existsSync,
  constants,
} from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const slug = "warbler";
const product = root;
const mac = process.platform === "darwin";
const platform = mac ? "mac" : "linux";
if (!["linux", "darwin"].includes(process.platform))
  throw Error(
    "Build on the target system. Use the native CI job or a matching checkout.",
  );
const run = (cmd, ...args) =>
  execFileSync(cmd, args, { cwd: product, stdio: "inherit" });
const { version } = JSON.parse(readFileSync(join(product, "package.json")));
const build = resolve(
  root,
  ".local",
  slug,
  "releases",
  "Warbler-" + process.platform + "-" + process.arch,
);
const beta = process.env.WARBLER_RELEASE === "1";
const out = join(root, beta ? ".local/warbler-beta" : ".local/packages");
if (
  beta &&
  (process.arch !== (mac ? "arm64" : "x64") ||
    process.env.GITHUB_REF !== "refs/tags/v" + version)
)
  throw Error(
    "Release requires a matching version tag and native architecture",
  );
if (beta) {
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  if (
    git("status", "--porcelain") ||
    git("rev-parse", "refs/tags/v" + version + "^{commit}") !==
      git("rev-parse", "HEAD")
  )
    throw Error("Build from a clean version tag");
}
const source = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: root,
  encoding: "utf8",
}).trim();
if (!/^[a-f0-9]{40}$/.test(source)) throw Error("Invalid source revision");
if (
  beta ||
  [
    "build/bin/warbler-listener",
    "ggml-base.en-q5_1.bin",
    "ggml-small.en-q5_1.bin",
  ].some((file) => !existsSync(join(root, ".local/warbler", file)))
)
  run("bash", "desktop/prepare.sh");
run("bun", "run", "check");
run("bun", "run", "test");
run("bun", "run", "desktop");
run("node", "tests/speech.mjs");
run("node", mac ? "tests/mac.mjs" : "tests/desktop.mjs");
if (mac)
  run("codesign", "--verify", "--deep", "--strict", join(build, "Warbler.app"));
if (beta) {
  if (source !== process.env.GITHUB_SHA)
    throw Error("Checkout does not match tag");
  run("node", "tests/rehearsal.mjs");
  if (mac) {
    run("node", "release/sign.mjs", "app", join(build, "Warbler.app"));
    run("node", "tests/mac.mjs");
  }
}
{
  mkdirSync(out, { recursive: true });
  // Two unpacked copies of the app are over 1 GB. /tmp is often RAM on Linux.
  const stage = mkdtempSync(join(root, ".local", "stage-"));
  try {
    const name = beta
      ? "warbler-" +
        version +
        "-" +
        platform +
        "-" +
        process.arch +
        (mac ? ".dmg" : ".tar.gz")
      : [
          slug,
          version,
          platform,
          process.arch,
          source.slice(0, 9),
          Date.now(),
        ].join("-") + (mac ? ".dmg" : ".tar.gz");
    const file = join(out, name);
    if (mac) {
      run("ditto", join(build, "Warbler.app"), join(stage, "Warbler.app"));
      run("node", "release/installer.mjs", join(stage, "Warbler.app"), file);
      if (beta) run("node", "release/sign.mjs", "dmg", file);
      run("hdiutil", "verify", file);
      if (beta) {
        const bundle = join(stage, "Warbler.app");
        run("xcrun", "stapler", "staple", bundle);
        run("xcrun", "stapler", "validate", bundle);
        run(
          "ditto",
          "-c",
          "-k",
          "--keepParent",
          bundle,
          file.replace(/\.dmg$/, ".zip"),
        );
        const zip = file.replace(/\.dmg$/, ".zip");
        const digest = createHash("sha256");
        for await (const chunk of createReadStream(zip)) digest.update(chunk);
        writeFileSync(
          zip + ".sha256",
          digest.digest("hex") + "  " + name.replace(/\.dmg$/, ".zip") + "\n",
        );
      }
      const mount = mkdtempSync(join(tmpdir(), "warbler-volume-"));
      try {
        run(
          "hdiutil",
          "attach",
          "-readonly",
          "-nobrowse",
          "-mountpoint",
          mount,
          file,
        );
        try {
          run(
            "codesign",
            "--verify",
            "--strict",
            "--deep",
            join(mount, "Warbler.app"),
          );
          if (
            !existsSync(join(mount, ".DS_Store")) ||
            !existsSync(join(mount, ".background.tiff")) ||
            !existsSync(join(mount, "Applications"))
          )
            throw Error("Missing Applications shortcut");
        } finally {
          run("hdiutil", "detach", mount);
        }
      } finally {
        rmdirSync(mount);
      }
    } else {
      cpSync(build, join(stage, "Warbler"), {
        recursive: true,
        verbatimSymlinks: true,
        mode: constants.COPYFILE_FICLONE,
      });
      cpSync(join(product, "omarchy"), join(stage, "omarchy"), {
        recursive: true,
      });
      run("tar", "-czf", file, "-C", stage, "Warbler", "omarchy");
      const unpack = join(stage, "unpacked");
      mkdirSync(unpack);
      run("tar", "-xzf", file, "-C", unpack);
      run("diff", "-qr", join(stage, "Warbler"), join(unpack, "Warbler"));
      run("diff", "-qr", join(stage, "omarchy"), join(unpack, "omarchy"));
    }
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    const sha256 = hash.digest("hex");
    writeFileSync(file + ".sha256", sha256 + "  " + name + "\n");
    writeFileSync(
      file + ".json",
      JSON.stringify(
        {
          name,
          slug,
          version,
          platform,
          arch: process.arch,
          source,
          sha256,
          at: new Date().toISOString(),
          preview: !beta,
          notarized: mac && beta,
        },
        null,
        2,
      ),
    );
    console.log(
      beta ? "Verified release candidate" : "Verified local preview",
      file,
    );
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
