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
const { ask, localModels, askLocal, chunkBytes } = require("./engine.cjs");
const { reviewBuffer } = require("./recheck.cjs");
const { listener } = require("./listener.cjs");
const { askThread, executable, listThreads } = require("./t3.cjs");
const t3 = executable();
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
  for (const who of Object.keys(s.buffers)) flush(s, who, true);
  s.jobs.finally(() => {
    s.listener.close();
    if (session === s) {
      session = null;
      send({ stopped: true, error });
    }
  });
}
function flush(s, who, final = false, limit = 160000) {
  const data = s.buffers[who];
  if (!data || data.length < 2) return;
  const size = final ? data.length : Math.min(data.length, limit);
  const pcm = data.subarray(0, size);
  s.buffers[who] = data.subarray(size);
  if (size < 3200) return;
  const t = Math.max(
    0,
    Math.round((Date.now() - s.start) / 1000 - data.length / 32000),
  );
  if (s.queued >= 8) {
    if (!s.closed)
      stop("The computer couldn’t keep up. Transcription stopped.");
    return;
  }
  const captured = Date.now() - Math.ceil(data.length / 32);
  s.queued++;
  s.jobs = s.jobs
    .then(async () => {
      if (s !== session) return;
      const text = await s.listener.read(pcm);
      if (text && session === s) {
        const id = String(++s.sequence);
        s.review?.remember(id, pcm, captured);
        send({ line: { id, t, text, who } });
      }
    })
    .catch(() => {
      if (session === s)
        stop("Local transcription failed. Check Whisper and the model.");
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
  s.buffers[who] = Buffer.concat([s.buffers[who] ?? Buffer.alloc(0), data]);
  while (!s.closed) {
    const size = chunkBytes(s.buffers[who]);
    if (!size) break;
    flush(s, who, false, size);
  }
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
    send({ systemInputs: true });
    return;
  }
  execFile(
    "pactl",
    ["--format=json", "list", "sources"],
    { timeout: 2500, env: { ...process.env, OPENAI_API_KEY: "" } },
    (error, stdout) => {
      let microphones = [];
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
      } catch {}
      inputs = new Set(microphones.map((m) => m.id));
      send({ microphones });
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
  const precise = prefs.precise === true;
  const check = !precise && prefs.recheck === true;
  const small = resource("ggml-small.en-q5_1.bin");
  const live = precise ? small : resource("ggml-base.en-q5_1.bin");
  if (!cli || !fs.existsSync(live) || (check && !fs.existsSync(small))) {
    send({ error: "Install whisper-cpp and the English model first." });
    return;
  }
  if (cloud && !process.env.OPENAI_API_KEY) {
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
    listener: listener(
      resource("warbler-listener"),
      cli,
      live,
      () =>
        send({ notice: "Using the slower local recognizer for this call." }),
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
  publish(cloud ? "research" : "local");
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
ipcMain.on("command", async (e, msg) => {
  if (
    !panel ||
    e.sender !== panel.webContents ||
    e.senderFrame !== panel.webContents.mainFrame ||
    !msg
  )
    return;
  switch (msg.action) {
    case "inputs":
      listInputs();
      break;
    case "options":
      listInputs();
      send({ openAI: !!process.env.OPENAI_API_KEY, t3: !!t3 });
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
        for (const who of Object.keys(s.buffers)) flush(s, who, true);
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
        const finding = await askThread(t3, msg, pendingThread.signal);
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
            ? await ask(msg.text)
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
  Menu.setApplicationMenu(
    mac
      ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }])
      : null,
  );
  publish("idle");
  const area = screen.getDisplayNearestPoint(
    screen.getCursorScreenPoint(),
  ).workArea;
  const width = Math.min(392, area.width - 32);
  expandedHeight = Math.min(492, area.height - 36);
  panel = new BrowserWindow({
    title: "Warbler",
    icon: path.join(__dirname, "warbler.png"),
    width,
    height: expandedHeight,
    x: area.x + area.width - width - 18,
    y: area.y + 18,
    minWidth: 340,
    minHeight: 76,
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
  panel.loadFile(path.join(__dirname, "index.html"));
});
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => {
  pendingThread?.abort();
  globalShortcut.unregisterAll();
  stop();
});
