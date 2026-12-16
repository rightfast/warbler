import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventEmitter } from "node:events";
import updater from "../desktop/update.cjs";
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const suffix = "mac-arm64.zip";
const data = {
  sha256: createHash("sha256").update("bird").digest("hex"),
  size: 4,
};
function feed(version) {
  const payload = JSON.stringify({ version, assets: { [suffix]: data } });
  return JSON.stringify({
    payload,
    signature: sign(null, Buffer.from(payload), privateKey).toString("base64"),
  });
}
test("only newer, signed, matching stable builds qualify", () => {
  const check = (raw) => updater.candidate(raw, "0.9.1", suffix, publicKey);
  assert.equal(check(feed("0.9.1")), null);
  assert.equal(check(feed("0.8.9")), null);
  assert.equal(check(feed("0.10.0")).version, "0.10.0");
  assert.throws(() => check(feed("0.10.0").replace("0.10.0", "0.11.0")));
  assert.throws(() => check(feed("0.10.0-beta")));
  assert.throws(() =>
    updater.candidate(feed("0.10.0"), "0.9.1", "linux-x64.tar.gz", publicKey),
  );
});
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "warbler-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test("reject truncated, oversized and substituted packages", async (t) => {
  const dir = temp(t);
  for (const bad of ["bir", "birds", "worm"])
    await assert.rejects(
      updater.download(data, join(dir, bad), new Response(bad)),
    );
  await updater.download(data, join(dir, "valid"), new Response("bird"));
});
test("signed feed reaches native updater, restart only after download and outside calls", async (t) => {
  const dir = temp(t);
  const autoUpdater = new EventEmitter();
  let url,
    restarts = 0,
    busy = false,
    status;
  const ready = Promise.withResolvers();
  Object.assign(autoUpdater, {
    setFeedURL: (opts) => (url = opts.url),
    checkForUpdates: () => ready.resolve(),
    quitAndInstall: () => restarts++,
  });
  const control = updater.updates({
    autoUpdater,
    mac: true,
    arch: "arm64",
    key: publicKey,
    request: async () => new Response(feed("0.10.0")),
    app: {
      getPath: () => dir,
      getVersion: () => "0.9.1",
      isInApplicationsFolder: () => true,
      commandLine: { hasSwitch: () => true },
    },
    send: ({ update }) => (status = update),
    busy: () => busy,
  });
  control.handle({ action: "automatic", value: false });
  assert(existsSync(join(dir, "disable-updates")));
  control.handle({ action: "checkUpdate" });
  await ready.promise;
  t.after(() => autoUpdater.emit("update-not-available"));
  const entry = await (await fetch(url)).json();
  assert.equal(entry.sha256, data.sha256);
  assert.equal(
    entry.url,
    "https://github.com/rightfast/warbler/releases/download/v0.10.0/warbler-0.10.0-mac-arm64.zip",
  );
  const restart = () => control.handle({ action: "installUpdate" });
  restart();
  autoUpdater.emit("update-downloaded");
  assert.equal(status.state, "ready");
  busy = true;
  restart();
  assert.equal(restarts, 0);
  busy = false;
  restart();
  restart();
  assert.equal(restarts, 1);
});

test("Omarchy stages a signed tarball with the expected app version", async (t) => {
  const { execFileSync } = await import("node:child_process");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const dir = temp(t);
  const marker = join(dir, ".config/omarchy/plugins/rightfast.warbler");
  mkdirSync(marker, { recursive: true });
  writeFileSync(join(marker, ".rightfast"), "");
  const bundle = join(dir, "Warbler/resources/app");
  mkdirSync(bundle, { recursive: true });
  writeFileSync(
    join(bundle, "package.json"),
    JSON.stringify({ version: "0.10.0" }),
  );
  const bytes = execFileSync("tar", ["-czf", "-", "-C", dir, "Warbler"]);
  const payload = JSON.stringify({
    version: "0.10.0",
    assets: {
      "linux-x64.tar.gz": {
        size: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      },
    },
  });
  const manifest = JSON.stringify({
    payload,
    signature: sign(null, Buffer.from(payload), privateKey).toString("base64"),
  });
  const done = Promise.withResolvers();
  const control = updater.updates({
    app: {
      getPath: () => dir,
      getVersion: () => "0.9.1",
      commandLine: { hasSwitch: () => true },
    },
    mac: false,
    execPath: join(dir, ".local/share/rightfast/Warbler/Warbler"),
    key: publicKey,
    request: async (url) =>
      new Response(url.endsWith("json") ? manifest : bytes),
    busy: () => false,
    send: ({ update }) => {
      if (["ready", "manual", "failed"].includes(update.state))
        done.resolve(update.state);
    },
  });
  control.handle({ action: "checkUpdate" });
  assert.equal(await done.promise, "ready");
});
