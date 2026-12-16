const {
  app,
  BrowserWindow,
  ipcMain,
  globalShortcut,
  shell,
  Menu,
  dialog,
  screen,
} = require("electron");
const { spawn, execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { ask, localModels, askLocal, captureBuffer } = require("./engine.cjs");
const { reviewBuffer } = require("./recheck.cjs");
const { listener } = require("./listener.cjs");
const { askThread, executable, listThreads } = require("./t3.cjs");
const t3 = executable();
const plan = require("./plan.cjs");
const agents = require("./connections.cjs");
const scribe = require("./scribe.cjs");
let vault,
  catalog = [],
  connecting = false;
function capabilities() {
  send({
    openAI: !!(vault.get("openai") || process.env.OPENAI_API_KEY),
    connections: {
      persistent: vault.persistent,
      keys: agents.keys.filter((name) => !!vault.get(name)),
      agents: agents.names.filter((name) => agents.binaryFor(name)),
      plan: !!vault.get("plan"),
      catalog,
      connecting,
      mac: process.platform === "darwin",
    },
  });
}
async function configure(msg) {
  if (
    (session && msg.action !== "refreshPlan") ||
    starting ||
    connecting ||
    pendingThread
  )
    return;
  connecting = true;
  capabilities();
  try {
    if (msg.action === "key") {
      if (
        !agents.keys.includes(msg.name) ||
        typeof msg.value !== "string" ||
        msg.value.length > 1024 ||
        /[^!-~]/.test(msg.value)
      )
        throw Error();
      vault.set(msg.name, msg.value || null);
      send({ notice: msg.value ? "Key saved." : "Key removed." });
    } else if (msg.action === "disconnect") {
      catalog = [];
      await plan.disconnect(vault);
      send({ notice: "Disconnected." });
    } else {
      if (msg.action === "connect")
        await plan.connect(vault, (url) => shell.openExternal(url));
      if (vault.get("plan")) {
        catalog = await plan.models(vault);
        send({
          notice: catalog.length
            ? "ChatGPT connected."
            : "No eligible models found.",
        });
      }
    }
  } catch {
    send({
      notice:
        msg.action === "key"
          ? "Couldn’t save the key."
          : msg.action === "disconnect"
            ? "Local access cleared. Check connected apps in ChatGPT."
            : "Check your ChatGPT plan and try connecting again.",
    });
  } finally {
    connecting = false;
    capabilities();
  }
}
async function restoreProject() {
  const saved = vault.get("thread");
  if (!saved || !t3 || projectFolder) return;
  try {
    const list = await listThreads(t3, saved.folder);
    if (projectFolder) return;
    projectFolder = saved.folder;
    destinations = list;
    const matched = list.find(
      (t) =>
        t.id === saved.id &&
        t.mode === saved.mode &&
        t.title === saved.title &&
        t.model === saved.model,
    );
    send({
      threads: list,
      project: path.basename(projectFolder),
      selected: matched?.id,
    });
  } catch {}
}

let pendingThread, projectFolder;
let destinations = [];
const records = require("./records.cjs").archive(app.getPath("userData"));
let prefs = {};
const mac = process.platform === "darwin";
// Keep the native Wayland surface. Chromium still probes Vulkan with --disable-vulkan.
const wayland =
  process.platform === "linux" &&
  !!process.env.WAYLAND_DISPLAY &&
  !process.argv.includes("--ozone-platform=x11");
if (wayland) app.disableHardwareAcceleration();
app.commandLine.appendSwitch("enable-features", "GlobalShortcutsPortal");
let expandedHeight = 492;
function compact(value) {
  if (!panel || panel.isDestroyed()) return;
  const bounds = panel.getBounds();
  if (value && bounds.height > 90) expandedHeight = bounds.height;
  const height = value ? 76 : expandedHeight;
  panel.setMinimumSize(340, value ? 76 : 380);
  panel.setSize(bounds.width, height);
  // Changing the Wayland buffer alone can leave an invisible input area on Hyprland.
  if (plugin && wayland) {
    const rule = `hl.dsp.window.resize({x=${bounds.width},y=${height},relative=false,window="pid:${process.pid}"})`;
    const move = `hl.dsp.window.move({x=0,y=${Math.round((height - bounds.height) / 2)},relative=true,window="pid:${process.pid}"})`;
    const helper = spawn(
      "hyprctl",
      ["--batch", `dispatch ${rule} ; dispatch ${move}`],
      { stdio: "ignore", env: { ...process.env, OPENAI_API_KEY: "" } },
    );
    helper.on("error", () =>
      send({ notice: "Couldn’t resize the overlay. Drag its edge to adjust." }),
    );
  }
  send({ compact: value });
}
let panel,
  session,
  destination,
  starting = false;
const plugin = process.env.WARBLER_OMARCHY === "1";
const status = path.join(app.getPath("home"), ".local/state/warbler/status");
function publish(value) {
  if (!plugin) return;
  try {
    fs.mkdirSync(path.dirname(status), { recursive: true, mode: 0o700 });
    fs.writeFileSync(status, value, { mode: 0o600 });
  } catch {}
}
if (!app.requestSingleInstanceLock()) app.exit(0);
else
  app.on("second-instance", (_, args) => {
    const key = args.find((arg) => /^--clip=[125s]$/.test(arg));
    if (key && session && !session.closed) {
      if (prefs.shortcuts === false) return;
      const n = Number(key.at(-1)) || 0;
      if (!n) {
        compact(false);
        panel.show();
      }
      send({ key: n });
      return;
    }
    compact(false);
    panel?.show();
    panel?.focus();
  });
const resource = (name) => path.join(process.resourcesPath, name);
function send(detail) {
  if (panel && !panel.isDestroyed()) panel.webContents.send("event", detail);
}
function stop(error) {
  starting = false;
  const s = session;
  if (!s || s.closed) return;
  s.closed = true;
  s.review?.close();
  publish("idle");
  globalShortcut.unregisterAll();
  send({ stopMic: true });
  for (const child of s.children) child.kill();
  for (const who of Object.keys(s.buffers))
    flush(s, who, s.buffers[who].drain());
  s.jobs.finally(() => {
    s.listener.close();
    if (session === s) {
      session = null;
      send({ stopped: true, error });
    }
  });
}
function flush(s, who, pcm, ageBytes = pcm.length) {
  if (pcm.length < 3200) return;
  const t = Math.max(
    0,
    Math.round((Date.now() - s.start) / 1000 - ageBytes / 32000),
  );
  if (s.queued >= 8) {
    if (!s.closed)
      stop("The computer couldn’t keep up. Transcription stopped.");
    return;
  }
  const captured = Date.now() - Math.ceil(ageBytes / 32);
  s.queued++;
  s.jobs = s.jobs
    .then(async () => {
      if (s !== session || s.transcriptionFailed) return;
      const text = await s.listener.read(pcm, who);
      if (text && session === s) {
        const id = String(++s.sequence);
        s.review?.remember(id, pcm, captured);
        send({ line: { id, t, text, who } });
      }
    })
    .catch(() => {
      s.transcriptionFailed = true;
      if (session === s)
        stop(
          s.remote
            ? "Cloud transcription stopped. Check your connection and key."
            : "Local transcription failed. Check Whisper and the model.",
        );
    })
    .finally(() => s.queued--);
}
function feed(s, who, data) {
  if (!s || s !== session || s.closed) return;
  const now = Date.now();
  if (now - (s.meters[who] ?? 0) >= 180) {
    s.meters[who] = now;
    let peak = 0;
    for (let i = 0; i + 1 < data.length; i += 2)
      peak = Math.max(peak, Math.abs(data.readInt16LE(i)));
    send({ meter: { who, peak } });
  }
  const buffer = (s.buffers[who] ??= captureBuffer());
  buffer.push(data, (pcm, ageBytes) => {
    flush(s, who, pcm, ageBytes);
    return !s.closed;
  });
}
function source(s, who, cmd, args) {
  const child = spawn(cmd, args, {
    stdio: ["ignore", "pipe", "ignore"],
    env: { ...process.env, OPENAI_API_KEY: "" },
  });
  s.children.push(child);
  child.stdout.on("data", (data) => feed(s, who, data));
  const fail = () => {
    if (s === session && !s.closed)
      stop(who + " audio unavailable. Check the input device and permissions.");
  };
  child.on("error", fail);
  child.on("close", fail);
}
let models = [];
let inputs = new Set();
function listInputs() {
  if (mac) {
    const access =
      require("electron").systemPreferences.getMediaAccessStatus("microphone");
    send({ systemInputs: true, micAccess: access });
    return;
  }
  execFile(
    "pactl",
    ["--format=json", "list", "sources"],
    { timeout: 2500, env: { ...process.env, OPENAI_API_KEY: "" } },
    (error, stdout) => {
      let microphones = [];
      let checked = false;
      try {
        if (!error)
          microphones = JSON.parse(stdout)
            .filter(
              (s) =>
                typeof s.name === "string" &&
                !s.name.endsWith(".monitor") &&
                (!s.monitor_of_sink ||
                  s.monitor_of_sink === "n/a" ||
                  s.monitor_of_sink === 4294967295),
            )
            .map((s) => ({ id: s.name, label: s.description || s.name }));
        checked = !error;
      } catch {}
      inputs = new Set(microphones.map((m) => m.id));
      send({
        microphones,
        micAccess: !checked
          ? "unknown"
          : microphones.length
            ? "available"
            : "missing",
      });
    },
  );
}
function start(cloud) {
  const cli = [
    resource("whisper-cli"),
    "/opt/homebrew/bin/whisper-cli",
    "/usr/local/bin/whisper-cli",
    "/usr/bin/whisper-cli",
  ].find((p) => fs.existsSync(p));
  const remote = prefs.speech;
  if (
    remote &&
    (!scribe.providers.includes(remote) ||
      !vault.get(remote) ||
      prefs.audioConsent !== true)
  ) {
    starting = false;
    send({
      error: "Choose a connected transcription service and confirm consent.",
      stopMic: true,
    });
    return;
  }
  const precise = prefs.precise === true;
  const check = !remote && !precise && prefs.recheck === true;
  const small = resource("ggml-small.en-q5_1.bin");
  const live = precise ? small : resource("ggml-base.en-q5_1.bin");
  if (!cli || !fs.existsSync(live) || (check && !fs.existsSync(small))) {
    send({ error: "Install whisper-cpp and the English model first." });
    return;
  }
  if (cloud && !vault.get("openai") && !process.env.OPENAI_API_KEY) {
    send({
      error: "Set OPENAI_API_KEY when starting Warbler or uncheck research.",
    });
    return;
  }
  if (mac && prefs.input !== "call" && !starting) {
    starting = true;
    send({ requestMic: true, cloud, device: prefs.device });
    return;
  }
  if (
    !mac &&
    prefs.input !== "call" &&
    prefs.device &&
    !inputs.has(prefs.device)
  ) {
    send({ error: "Open Settings and choose an available microphone." });
    return;
  }
  starting = false;
  destination = new Date().toISOString().replaceAll(":", "-") + ".md";
  const s = (session = {
    remote,
    listener: remote
      ? scribe.speech(remote, vault.get(remote))
      : listener(
          resource("warbler-listener"),
          cli,
          live,
          () =>
            send({
              notice: "Using the slower local recognizer for this call.",
            }),
          false,
        ),
    sequence: 0,
    review: check
      ? reviewBuffer(() =>
          listener(resource("warbler-listener"), cli, small, () => {}, false),
        )
      : undefined,
    cloud,
    children: [],
    meters: {},
    buffers: {},
    queued: 0,
    start: Date.now(),
    jobs: Promise.resolve(),
  });
  if (mac) {
    if (prefs.input !== "mic")
      source(s, "Call", resource("audiotee"), ["--sample-rate", "16000"]);
  } else
    for (const [who, device] of [
      ["Mic", prefs.device || "@DEFAULT_SOURCE@"],
      ["Call", "@DEFAULT_MONITOR@"],
    ])
      if (prefs.input !== (who === "Mic" ? "call" : "mic"))
        source(s, who, "parec", [
          "--raw",
          "--format=s16le",
          "--rate=16000",
          "--channels=1",
          "--device=" + device,
        ]);
  send({ started: true });
  publish(cloud || remote ? "research" : "local");
  if (plugin || prefs.shortcuts === false) return;
  for (const key of ["1", "2", "5", "S"]) {
    const combo = "Control+Alt+" + key;
    try {
      if (
        globalShortcut.register(combo, () => {
          if (key === "S") {
            compact(false);
            panel.show();
          }
          send({ key: Number(key) || 0 });
        })
      )
        continue;
    } catch {}
    send({
      notice: "A system shortcut is unavailable. Use the panel controls.",
    });
  }
}
let updater;
ipcMain.on("command", async (e, msg) => {
  if (
    !panel ||
    e.sender !== panel.webContents ||
    e.senderFrame !== panel.webContents.mainFrame ||
    !msg
  )
    return;
  switch (msg.action) {
    case "checkUpdate":
    case "installUpdate":
    case "automatic":
      updater.handle(msg);
      break;
    case "connect":
    case "refreshPlan":
    case "disconnect":
    case "key":
      await configure(msg);
      break;
    case "forgetThread":
      try {
        vault.set("thread", null);
        projectFolder = undefined;
        destinations = [];
        send({ threads: [], project: "" });
      } catch {
        send({ notice: "Could not forget this project." });
      }
      break;
    case "handoff": {
      try {
        if (
          typeof msg.text !== "string" ||
          msg.text.length > 30000 ||
          !msg.text.trim()
        )
          throw Error();
        if (
          !["draft", "chatApp", "chatWeb", "claudeWeb", "claudeApp"].includes(
            msg.target,
          )
        )
          throw Error();
        if (msg.target === "draft")
          await shell.openExternal(agents.draft(msg.text));
        else {
          require("electron").clipboard.writeText(msg.text);
          if (msg.target === "chatApp" && mac) {
            await require("node:util").promisify(execFile)("/usr/bin/open", [
              "-b",
              "com.openai.chat",
            ]);
          } else if (msg.target === "claudeApp")
            await shell.openExternal("claude://claude.ai/new");
          else if (msg.target === "chatWeb" || msg.target === "claudeWeb")
            await shell.openExternal(
              msg.target === "chatWeb"
                ? "https://chatgpt.com/"
                : "https://claude.ai/new",
            );
        }
        send({
          notice:
            msg.target === "draft"
              ? "Review the draft in Claude."
              : "Copied. Paste into the chat to review.",
        });
      } catch {
        send({ notice: "Couldn’t open the app. Use Copy prompt instead." });
      }
      break;
    }
    case "cancelAsk":
      pendingThread?.abort();
      break;
    case "agent": {
      const { requestId } = msg;
      if (
        !session ||
        session.closed ||
        pendingThread ||
        connecting ||
        !/^[-a-f0-9]{36}$/.test(requestId)
      ) {
        send({ reply: { requestId } });
        break;
      }
      pendingThread = new AbortController();
      try {
        const signal = AbortSignal.any([
          pendingThread.signal,
          AbortSignal.timeout(60000),
        ]);
        const finding = await agents.answer(
          vault,
          msg,
          signal,
          models,
          catalog,
        );
        signal.throwIfAborted();
        send({ reply: { requestId, finding } });
      } catch {
        send({ reply: { requestId } });
      } finally {
        pendingThread = undefined;
      }
      break;
    }
    case "inputs":
      listInputs();
      break;
    case "options":
      updater.report();
      capabilities();
      void restoreProject();
      listInputs();
      send({ t3: !!t3 });
      models = await localModels();
      send({ models });
      break;
    case "compact":
      compact(!!msg.value);
      break;
    case "close":
      if (session) compact(true);
      else panel.close();
      break;
    case "start":
      if (updater.locked()) break;
      if (connecting) {
        send({ error: "Finish connection setup first." });
        break;
      }
      if (!session && !starting) {
        prefs = msg.prefs ?? {};
        start(!!msg.cloud);
      }
      break;
    case "micReady":
      if (starting) start(!!msg.cloud);
      break;
    case "micError":
      starting = false;
      if (session) stop("Microphone disconnected.");
      else
        send({
          error: msg.missing
            ? "Choose an available microphone in Settings."
            : "Allow Warbler in System Settings → Privacy & Security → Microphone, then try again.",
          stopMic: true,
        });
      break;
    case "pcm":
      if (mac && session) feed(session, "Mic", Buffer.from(msg.data));
      break;
    case "cancelReview":
      session?.review?.cancel();
      break;
    case "review": {
      const s = session;
      if (!s || s.closed || !s.review) break;
      const id = msg.id;
      let words = {};
      try {
        words = await s.review.check(msg.ids, (i, n) =>
          send({ notice: `Checking clip on this device… ${i} of ${n}` }),
        );
      } catch {
        /* Keep the live words if the second pass fails. */
      }
      if (session === s && !s.closed) send({ reviewed: { id, words } });
      break;
    }
    case "flush": {
      const s = session;
      if (s && !s.closed) {
        for (const who of Object.keys(s.buffers))
          flush(s, who, s.buffers[who].drain());
        s.jobs.then(() => {
          if (session === s && !s.closed) send({ flushed: true });
        });
      }
      break;
    }
    case "stop":
      stop();
      break;
    case "project": {
      if (!session || session.closed || pendingThread || !t3) break;
      try {
        const result = await dialog.showOpenDialog(panel, {
          title: "Choose a T3 Code project",
          properties: ["openDirectory"],
        });
        if (result.canceled) {
          send({ choosing: false });
          break;
        }
        projectFolder = result.filePaths[0];
        destinations = await listThreads(t3, projectFolder);
        send({
          choosing: false,
          threads: destinations,
          project: path.basename(projectFolder),
        });
      } catch {
        destinations = [];
        send({
          choosing: false,
          threads: [],
          notice:
            "Couldn’t read this project. Check that it’s open in T3 Code.",
        });
      }
      break;
    }
    case "thread": {
      const { requestId } = msg;
      if (!session || session.closed || pendingThread || !t3) {
        send({ reply: { requestId } });
        break;
      }
      pendingThread = new AbortController();
      try {
        const selected = destinations.find((t) => t.id === msg.thread);
        if (
          !selected ||
          !(await listThreads(t3, projectFolder)).some(
            (t) =>
              t.id === selected.id &&
              t.mode === selected.mode &&
              t.model === selected.model &&
              t.title === selected.title,
          )
        )
          throw Error("Destination changed");
        if (typeof msg.question !== "string" || msg.question.length > 500)
          throw Error();
        const folder = projectFolder;
        pendingThread.signal.throwIfAborted();
        const finding = await askThread(t3, msg, pendingThread.signal);
        try {
          vault.set("thread", { ...selected, folder });
        } catch {}
        send({ reply: { requestId, finding } });
      } catch {
        send({ reply: { requestId } });
      } finally {
        pendingThread = undefined;
      }
      break;
    }
    case "ask":
      if (
        !session ||
        session.closed ||
        session.busy ||
        !(session.cloud ? !msg.model : models.includes(msg.model))
      ) {
        send({ error: "Research unavailable. Copy the prompt instead." });
        return;
      }
      {
        const s = session;
        s.busy = true;
        try {
          const finding = s.cloud
            ? await ask(
                msg.text,
                vault.get("openai") || process.env.OPENAI_API_KEY,
              )
            : await askLocal(msg.model, msg.text);
          if (s === session || !session) send({ finding });
        } catch {
          send({
            error: "Research failed. The clip is saved. Try Copy prompt.",
          });
        } finally {
          s.busy = false;
        }
      }
      break;
    case "source":
      if (URL.canParse(msg.url) && new URL(msg.url).protocol === "https:")
        shell.openExternal(msg.url);
      break;
    case "reset":
      if (!session && !pendingThread && !starting) {
        destination = undefined;
        panel.webContents.reload();
      }
      break;
    case "history":
      if (session || starting) break;
      try {
        if (msg.remove) records.remove(msg.remove);
        if (msg.open)
          send({ record: { id: msg.open, text: records.read(msg.open) } });
        else send({ history: records.list(msg.query), dir: records.dir });
      } catch {
        send({
          notice: "Couldn’t open Meetings. Check the folder and try again.",
        });
      }
      break;
    case "checkpoint":
      if (session && !session.closed && destination && prefs.save !== false) {
        try {
          records.write(
            destination,
            "# Interrupted call · last saved text\n\n" + msg.text,
          );
        } catch {
          send({
            notice: "Auto-save failed. Copy your record before closing.",
          });
        }
      }
      break;
    case "save":
      if (destination && !session && prefs.save !== false) {
        try {
          records.write(destination, msg.text);
          send({ saved: "Saved in Meetings." });
        } catch {
          send({ error: "Couldn’t save. Copy the record before closing." });
        }
      }
      break;
    case "show":
      if (destination && fs.existsSync(path.join(records.dir, destination)))
        shell.showItemInFolder(path.join(records.dir, destination));
      break;
  }
});
app.whenReady().then(() => {
  vault = require("./vault.cjs").vault(
    path.join(app.getPath("userData"), "connections.bin"),
    require("electron").safeStorage,
  );
  Menu.setApplicationMenu(
    mac
      ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }])
      : null,
  );
  publish("idle");
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const area = display.workArea;
  const sizes = path.join(app.getPath("userData"), "panel-sizes.json");
  let saved = {};
  try {
    const data = JSON.parse(fs.readFileSync(sizes, "utf8"));
    if (data && typeof data === "object" && !Array.isArray(data)) saved = data;
  } catch {}
  const size = saved[display.id];
  const width = Math.max(
    340,
    Math.min(Number.isInteger(size?.width) ? size.width : 392, area.width - 36),
  );
  expandedHeight = Math.max(
    380,
    Math.min(
      Number.isInteger(size?.height) ? size.height : 492,
      area.height - 36,
    ),
  );
  panel = new BrowserWindow({
    title: "Warbler",
    icon: path.join(__dirname, "warbler.png"),
    width,
    height: expandedHeight,
    x: area.x + area.width - width - 18,
    y: area.y + 18,
    minWidth: 340,
    minHeight: 380,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: true,
    skipTaskbar: plugin,
    fullscreenable: false,
    show: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  let resizeTimer;
  function rememberSize() {
    if (!panel || panel.isDestroyed()) return;
    const bounds = panel.getBounds();
    if (bounds.height < 380) return;
    const id = screen.getDisplayMatching(bounds).id;
    saved[id] = { width: bounds.width, height: bounds.height };
    try {
      fs.writeFileSync(sizes, JSON.stringify(saved));
    } catch {}
  }
  panel.on("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(rememberSize, 250);
  });
  panel.on("close", rememberSize);
  if (mac) panel.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  panel.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  panel.webContents.on("will-navigate", (e) => e.preventDefault());
  panel.webContents.once("did-finish-load", () => panel.show());
  panel.on("close", (e) => {
    if (session) {
      e.preventDefault();
      compact(true);
    }
  });
  panel.webContents.on("before-input-event", (e, input) => {
    if (
      session &&
      (input.key === "F5" ||
        ((input.meta || input.control) && input.key.toLowerCase() === "r"))
    )
      e.preventDefault();
  });
  panel.webContents.on("render-process-gone", () => stop());
  updater = require("./update.cjs").updates({
    app,
    autoUpdater: require("electron").autoUpdater,
    shell,
    send,
    busy: () =>
      !!(session || starting || pendingThread || connecting || destination),
  });
  panel.loadFile(path.join(__dirname, "index.html"));
});
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => {
  pendingThread?.abort();
  globalShortcut.unregisterAll();
  stop();
});
