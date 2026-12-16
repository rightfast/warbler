const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile, spawn } = require("node:child_process");
const run = require("node:util").promisify(execFile);
const releases = "https://github.com/rightfast/warbler/releases";
function candidate(raw, current, suffix, key) {
  const { payload, signature } = JSON.parse(raw);
  if (
    !crypto.verify(
      null,
      Buffer.from(payload),
      key,
      Buffer.from(signature, "base64"),
    )
  )
    throw Error("Signature mismatch");
  const { version, assets } = JSON.parse(payload);
  if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version))
    throw Error("Invalid version");
  const delta = version
    .split(".")
    .map((n, i) => Number(n) - Number(current.split(".")[i]))
    .find((n) => n !== 0);
  if (!(delta > 0)) return null;
  const { sha256, size } = assets[suffix];
  if (
    !/^[a-f0-9]{64}$/.test(sha256) ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > 1500000000
  )
    throw Error("Invalid asset");
  return {
    version,
    sha256,
    size,
    url:
      releases + "/download/v" + version + "/warbler-" + version + "-" + suffix,
  };
}
async function download(asset, file, response) {
  const hash = crypto.createHash("sha256");
  let bytes = 0;
  if (!response.ok) throw Error("Download failed");
  await require("node:stream/promises").pipeline(
    response.body,
    async function* (chunks) {
      for await (const chunk of chunks) {
        bytes += chunk.length;
        if (bytes > asset.size) throw Error("Oversized update");
        hash.update(chunk);
        yield chunk;
      }
    },
    fs.createWriteStream(file, { flags: "wx", mode: 0o600 }),
  );
  if (bytes !== asset.size || hash.digest("hex") !== asset.sha256)
    throw Error("Checksum mismatch");
}
function updates({
  app,
  autoUpdater,
  shell,
  send,
  busy,
  mac = process.platform === "darwin",
  arch = process.arch,
  execPath = process.execPath,
  key = fs.readFileSync(path.join(__dirname, "update.pub")),
  request = fetch,
}) {
  const dir = app.getPath("userData");
  // Only the single-instance owner cleans up interrupted or declined downloads.
  const cache = path.join(dir, "pending-updates");
  if (!mac)
    void fs.promises
      .readdir(cache)
      .then((names) =>
        Promise.all(
          names
            .filter((name) => /^upgrade-[a-zA-Z0-9]{6}$/.test(name))
            .map((name) =>
              fs.promises.rm(path.join(cache, name), {
                recursive: true,
                force: true,
              }),
            ),
        ),
      )
      .catch(() => {});
  const disabled = path.join(dir, "disable-updates");
  const version = app.getVersion();
  const managed = mac
    ? app.isInApplicationsFolder() && arch === "arm64"
    : execPath ===
        path.join(
          app.getPath("home"),
          ".local/share/rightfast/Warbler/Warbler",
        ) &&
      fs.existsSync(
        path.join(
          app.getPath("home"),
          ".config/omarchy/plugins/rightfast.warbler/.rightfast",
        ),
      );
  let enabled = !fs.existsSync(disabled),
    state = "idle",
    asset,
    stage,
    installing = false;
  const report = () =>
    send({ update: { version, enabled, state, next: asset?.version } });
  function set(next) {
    state = next;
    report();
  }
  async function check(manual = false) {
    if (busy() || installing || !["idle", "current", "failed"].includes(state))
      return;
    set("checking");
    try {
      const res = await request(releases + "/latest/download/updates.json", {
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw Error("No feed");
      asset = candidate(
        await res.text(),
        version,
        mac ? "mac-arm64.zip" : "linux-x64.tar.gz",
        key,
      );
      if (!asset) return set("current");
      if (!managed) return set("manual");
      if (!manual && (!enabled || busy())) return set("idle");
      set("downloading");
      if (mac) {
        // Squirrel receives only the verified URL and digest over a one-use local feed.
        const token = "/" + crypto.randomUUID();
        const server = require("node:http").createServer((req, res) => {
          if (req.url !== token) return res.writeHead(404).end();
          res
            .writeHead(200, { "Content-Type": "application/json" })
            .end(JSON.stringify({ ...asset, name: asset.version }));
        });
        const close = () => {
          server.close();
          autoUpdater.off("error", fail);
          autoUpdater.off("update-downloaded", done);
          autoUpdater.off("update-not-available", fail);
        };
        function fail() {
          close();
          set("failed");
        }
        function done() {
          close();
          set("ready");
        }
        server.once("error", fail);
        server.listen(0, "127.0.0.1", () => {
          autoUpdater.once("error", fail);
          autoUpdater.once("update-downloaded", done);
          autoUpdater.once("update-not-available", fail);
          try {
            autoUpdater.setFeedURL({
              url: "http://127.0.0.1:" + server.address().port + token,
            });
            autoUpdater.checkForUpdates();
          } catch {
            fail();
          }
        });
      } else {
        fs.mkdirSync(cache, { recursive: true, mode: 0o700 });
        stage = fs.mkdtempSync(path.join(cache, "upgrade-"));
        const file = path.join(stage, "update.tar.gz");
        await download(
          asset,
          file,
          await request(asset.url, { signal: AbortSignal.timeout(900000) }),
        );
        await run("tar", ["-xzf", file, "-C", stage]);
        fs.unlinkSync(file);
        if (
          JSON.parse(
            fs.readFileSync(
              path.join(stage, "Warbler/resources/app/package.json"),
            ),
          ).version !== asset.version
        )
          throw Error("Version mismatch");
        set("ready");
      }
    } catch {
      if (stage)
        await fs.promises
          .rm(stage, { recursive: true, force: true })
          .catch(() => {});
      set("failed");
    }
  }
  const automatic = () => {
    if (enabled && !busy()) void check();
  };
  if (!app.commandLine.hasSwitch("user-data-dir") && app.isPackaged) {
    setTimeout(automatic, 15000).unref();
    setInterval(automatic, 6 * 3600000).unref();
  }
  return {
    report,
    locked: () => installing,
    handle(msg) {
      if (busy() || installing) return;
      if (msg.action === "automatic" && typeof msg.value === "boolean") {
        try {
          if (msg.value) fs.rmSync(disabled, { force: true });
          else fs.writeFileSync(disabled, "off");
          enabled = msg.value;
          report();
        } catch {
          send({ notice: "Could not save update settings." });
        }
      } else if (msg.action === "checkUpdate") void check(true);
      else if (msg.action === "installUpdate") {
        if (state === "manual")
          return void shell.openExternal(releases + "/latest");
        if (state !== "ready") return;
        installing = true;
        if (mac) return autoUpdater.quitAndInstall();
        const child = spawn(
          "/bin/bash",
          [
            "-c",
            `
 while kill -0 "$1" 2>/dev/null; do sleep .2; done
 if bash omarchy/install.sh; then
   cd "$HOME" && rm -rf -- "$2"
 else
   notify-send Warbler "Update failed. Try the download from GitHub."
 fi
 exec "$HOME/.local/bin/warbler"
 `,
            "warbler-update",
            String(process.pid),
            stage,
          ],
          { cwd: stage, detached: true, stdio: "ignore" },
        );
        child.once("error", () => {
          installing = false;
          set("failed");
        });
        child.once("spawn", () => {
          child.unref();
          app.quit();
        });
      }
    },
  };
}
module.exports = { candidate, download, updates };
