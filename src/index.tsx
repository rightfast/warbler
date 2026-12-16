import { Practice } from "./Practice";
import { Updates, type UpdateInfo } from "./Updates";
import { Ask, Connect, services, type Connections } from "./Ask";
import { LinkArrow } from "./arrow";
import { Meetings, Levels, loadPrefs, defaults } from "./Meetings";
import { useEffect, useState, useRef, useMemo } from "react";
import bird from "./bird.svg?raw";
import { copyText, downloadFile } from "./share";
import {
  cues,
  attachReply,
  lineText,
  clock,
  grab,
  notes,
  sample,
  rehearsal,
  merge,
  prompt,
  type Clip,
  type Finding,
  type Line,
} from "./model";
function prefsIssue(access: string) {
  if (access === "missing")
    return "No microphone found. Connect one or choose computer audio only.";
  if (access === "denied" || access === "restricted")
    return "Microphone access is off. Allow Warbler in System Settings or choose computer audio only.";
  return "";
}
type Bridge = { postMessage: (msg: Record<string, unknown>) => void };
type EventData = {
  micAccess?: string;
  update?: UpdateInfo;
  connections?: Connections;
  selected?: string;
  threads?: { id: string; title: string; model: string; mode: string }[];
  project?: string;
  choosing?: boolean;
  t3?: boolean;
  reply?: { requestId: string; finding?: Finding };
  models?: string[];
  openAI?: boolean;
  compact?: boolean;
  flushed?: boolean;
  reviewed?: { id: string; words: Record<string, string> };
  line?: Line;
  error?: string;
  key?: number;
  finding?: Finding;
  started?: boolean;
  stopped?: boolean;
  saved?: string;
  notice?: string;
};
const host = () => (window as Window & { warbler?: Bridge }).warbler;
const demoLines = sample.filter((l) => l.t <= 320);
const first = grab(demoLines, 260, 320);
const example = { ...first, finding: rehearsal(first) };
export function Bird({
  quiet,
  grab,
  label,
}: {
  quiet: boolean;
  grab: () => void;
  label: string;
}) {
  const [over, hover] = useState(false),
    [move, show] = useState("");
  const last = useRef(-1);
  useEffect(() => {
    if (
      !over ||
      !quiet ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      show("");
      return;
    }
    let timer: number, rest: number;
    function gesture() {
      const options = ["tilt", "blink", "stretch", "flick", "bob"];
      const next =
        (last.current + 1 + Math.floor(Math.random() * (options.length - 1))) %
        options.length;
      last.current = next;
      show(options[next]);
      rest = window.setTimeout(() => show(""), 850);
      timer = window.setTimeout(gesture, 3600 + Math.random() * 4000);
    }
    gesture();
    return () => {
      clearTimeout(timer);
      clearTimeout(rest);
    };
  }, [over, quiet]);
  return (
    <button
      className={"wb-bird " + (quiet ? move : "")}
      aria-label={label}
      onClick={grab}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") hover(true);
      }}
      onPointerLeave={() => hover(false)}
      dangerouslySetInnerHTML={{ __html: bird }}
    />
  );
}
export default function Warbler({ native = false }: { native?: boolean }) {
  const [info, setInfo] = useState<Connections>({
    keys: [],
    agents: [],
    persistent: false,
    connecting: false,
    plan: false,
    catalog: [],
    mac: false,
  });
  const [tried, setTried] = useState(() => {
    try {
      return native && localStorage.getItem("warbler.practiced") === "yes";
    } catch {
      return false;
    }
  });
  const [practice, setPractice] = useState(false);
  const [micAccess, setAccess] = useState("");
  const micIssue = prefsIssue(micAccess);
  const [speech, setSpeech] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [hasThread, setThreadAvailable] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo>();
  const [threads, setThreads] = useState<EventData["threads"]>();
  const [choosing, setChoosing] = useState(false);
  const [project, setProject] = useState("");
  const [thread, setThread] = useState("");
  const [view, setView] = useState("");
  const [prefs, setPrefs] = useState(() => (native ? loadPrefs() : defaults));
  const [compact, fold] = useState(false);
  const [lines, setLines] = useState<Line[]>(native ? [] : demoLines);
  const [clips, setClips] = useState<Clip[]>(native ? [] : [example]);
  const [time, tick] = useState(native ? 0 : 320),
    [running, run] = useState(false),
    [ended, end] = useState(false);
  const drag = useRef<number | undefined>(undefined);
  const [active, choose] = useState(0),
    [custom, pick] = useState(false),
    [range, span] = useState<number[]>([]);
  const [message, tell] = useState(""),
    [motion, pose] = useState(""),
    [starting, start] = useState(false);
  const [provider, chooseProvider] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [openAI, setOpenAI] = useState(false);
  const cloud = provider === "openai";
  const model = provider.startsWith("local:") ? provider.slice(6) : "";
  useEffect(() => {
    if (native) host()?.postMessage({ action: "options" });
  }, [native]);
  const [previous, setPrevious] = useState("");
  useEffect(() => {
    if (!native)
      try {
        setPrevious(localStorage.getItem("warbler.demo") ?? "");
      } catch {}
  }, [native]);
  const [saved, save] = useState(""),
    [consent, agree] = useState(false);
  const transcript = useRef<HTMLDivElement>(null),
    actions = useRef<HTMLDivElement>(null),
    stick = useRef(true);
  const timer = useRef<number | undefined>(undefined);
  const current = clips[active];
  const [sheet, showSheet] = useState(false);
  const [asking, compose] = useState(false);
  const [pausedAt, pauseAt] = useState<number>();
  const [unread, mark] = useState<string>();
  const [showRecord, showText] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  function openClip(index: number, fresh = false) {
    if (
      !sheet &&
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
    )
      lastFocus.current = document.activeElement;
    choose(index);
    compose(false);
    showSheet(true);
    if (clips[index]?.id === unread && !fresh) mark(undefined);
  }
  function back() {
    if (asking) {
      compose(false);
      return;
    }
    showSheet(false);
    requestAnimationFrame(() => {
      const n = lastFocus.current;
      n?.focus({ preventScroll: true });
      if (!n?.matches(":focus"))
        transcript.current?.focus({ preventScroll: true });
    });
  }
  function follow() {
    const n = transcript.current;
    if (n) n.scrollTop = n.scrollHeight;
    stick.current = true;
    pauseAt(undefined);
  }
  const inClip = useMemo(
    () => new Set(current?.lines.map((l) => l.id ?? l)),
    [current?.lines],
  );
  const sending = clips.some((c) => !!c.threadRequest);
  const pins = clips.flatMap((clip, index) =>
    clip.pinned.map((i) => ({ index, i, text: clip.finding?.questions[i] })),
  );
  const [waiting, wait] = useState<{ minutes: number; at: number }>(),
    [flushed, readyNow] = useState(false);
  const [reviewing, review] = useState<Clip>();
  const doubleCheck = native && !speech && prefs.recheck && !prefs.precise;
  const busy =
    !!reviewing ||
    !!waiting ||
    (!!clips[0] && !clips[0].finding && !clips[0].failed);
  const [away, fly] = useState(false);
  const working = native && (busy || sending);
  useEffect(() => {
    if (!working) {
      fly(false);
      return;
    }
    const id = setTimeout(() => {
      fly(true);
      animate("launch", 650);
    }, 250);
    return () => clearTimeout(id);
  }, [working]);
  function animate(state: string, ms: number) {
    clearTimeout(timer.current);
    pose(state);
    timer.current = window.setTimeout(() => pose(""), ms);
  }
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!running) return;
    const startTime = Date.now() - time * 1000;
    const id = setInterval(() => {
      const t = Math.floor((Date.now() - startTime) / 1000);
      tick(native ? t : Math.min(425, t));
      if (!native && t >= 425) run(false);
    }, 250);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => {
    if (!native && running) setLines(sample.filter((l) => l.t <= time));
  }, [time]);
  useEffect(() => {
    const node = transcript.current;
    if (node && !custom && !sheet && !compact && stick.current)
      node.scrollTop = node.scrollHeight;
  }, [lines, custom, sheet, compact]);
  useEffect(() => {
    const node = transcript.current;
    if (!node || !native || !running || sheet || compact || custom) return;
    let width = node.clientWidth;
    let top = node.scrollTop;
    let anchor: Element | undefined;
    let offset = 0;
    const remember = () => {
      if (!node.clientHeight) return;
      top = node.scrollTop;
      if (stick.current) return;
      const y = node.getBoundingClientRect().top;
      anchor =
        document
          .elementFromPoint(node.getBoundingClientRect().left + 20, y + 2)
          ?.closest("button") ?? undefined;
      offset = (anchor?.getBoundingClientRect().top ?? y) - y;
    };
    remember();
    const observer = new ResizeObserver(() => {
      if (!node.clientHeight) return;
      if (stick.current) node.scrollTop = node.scrollHeight;
      else if (width !== node.clientWidth && anchor?.isConnected)
        node.scrollTop =
          top +
          anchor.getBoundingClientRect().top -
          node.getBoundingClientRect().top -
          offset;
      width = node.clientWidth;
    });
    node.addEventListener("scroll", remember);
    observer.observe(node);
    return () => {
      node.removeEventListener("scroll", remember);
      observer.disconnect();
    };
  }, [native, running, sheet, compact, custom]);
  function receive(result: Finding | undefined, error?: string) {
    setClips((all) =>
      all.map((c, i) => (i ? c : { ...c, finding: result, failed: error })),
    );
    animate(result ? "landing" : "", 1350);
  }
  useEffect(() => {
    if (waiting && flushed) {
      wait(undefined);
      readyNow(false);
      capture(waiting.minutes, waiting.at);
    }
  }, [flushed, waiting]);
  function capture(minutes: number, at?: number) {
    if (ended || starting || (busy && at === undefined)) return;
    if (native && minutes > 0 && at === undefined) {
      if (!sheet) lastFocus.current = document.activeElement as HTMLElement;
      wait({ minutes, at: time });
      animate(native ? "hello" : "launch", native ? 250 : 950);
      tell("Catching the last words…");
      host()?.postMessage({ action: "flush" });
      return;
    }
    if (minutes === 0) {
      showSheet(false);
      compose(false);
      pick(!custom);
      span([]);
      tell("");
      return;
    }
    try {
      const clip =
        minutes === -1
          ? grab(
              lines,
              lines[Math.min(...range)].t,
              lines[Math.max(...range)].t,
            )
          : grab(lines, Math.max(0, (at ?? time) - minutes * 60), at ?? time);
      if (native) clip.id = crypto.randomUUID();
      if (at === undefined)
        animate(native ? "hello" : "launch", native ? 250 : 950);
      if (doubleCheck) {
        review(clip);
        pick(false);
        span([]);
        tell("Checking this clip on your device…");
        host()?.postMessage({
          action: "review",
          id: clip.id,
          ids: clip.lines.map((l) => l.id),
        });
      } else submitClip(clip);
    } catch {
      tell("No speech in this clip. Try a longer stretch or select a line.");
    }
  }
  function submitClip(clip: Clip, message = "") {
    review(undefined);
    setClips((all) => [clip, ...all]);
    if (native) {
      openClip(0, true);
    } else choose(0);
    tell(message);
    pick(false);
    span([]);

    if (native && provider)
      host()?.postMessage({
        action: "ask",
        model,
        text: cloud
          ? prompt(clip)
          : clip.lines.map((l) => l.who + ": " + l.text).join("\n"),
      });
    else if (native) {
      const finding = cues(clip);
      setClips((all) =>
        all.map((c) => (c.id === clip.id ? { ...c, finding } : c)),
      );
      animate("hello", 350);
    } else setTimeout(() => receive(rehearsal(clip)), 1450);
  }
  function finish() {
    review(undefined);
    if (waiting) {
      wait(undefined);
      readyNow(false);
    }
    run(false);
    pick(false);
    if (!native) end(true);
    else {
      setFinishing(true);
      tell("Finishing transcript…");
      start(true);
    }
    if (native) host()?.postMessage({ action: "stop" });
    else
      try {
        localStorage.setItem("warbler.demo", notes(lines, clips));
        setPrevious(notes(lines, clips));
        save("Last sample saved in this browser.");
      } catch {
        tell("Browser storage unavailable. Download the record instead.");
      }
  }
  useEffect(() => {
    const onNative = (event: Event) => {
      const d = (event as CustomEvent<EventData>).detail;
      if (d.micAccess) setAccess(d.micAccess);
      if (d.update) setUpdateInfo(d.update);
      if (d.connections) {
        setInfo(d.connections);
        if (speech && !d.connections.keys.includes(speech)) {
          setSpeech("");
          agree(false);
        }
      }
      if (d.models) setModels(d.models);
      if (d.openAI !== undefined) {
        setOpenAI(d.openAI);
        if (!d.openAI && cloud) {
          chooseProvider("");
          agree(false);
        }
      }
      if (d.choosing !== undefined) setChoosing(d.choosing);
      if (d.threads) {
        setThread(d.selected ?? "");
        setThreads(d.threads);
        setProject(d.project ?? "");
      }
      if (d.t3) setThreadAvailable(true);
      if (d.reply) {
        const { requestId, finding } = d.reply;
        const owner = clips.find((c) => c.threadRequest === requestId);
        if (owner && (!sheet || owner !== current)) mark(owner.id);
        setClips((all) => all.map((c) => attachReply(c, requestId, finding)));
        animate(finding ? "landing" : "", 1350);
        tell(finding ? "Answer received." : "");
      }
      if (
        d.reviewed &&
        reviewing &&
        reviewing.id === d.reviewed.id &&
        running
      ) {
        const { words } = d.reviewed;
        const updated = reviewing.lines.map((l) =>
          l.id && words[l.id] ? { ...l, text: words[l.id] } : l,
        );
        const replacements = new Map(
          reviewing.lines.map((l, i) => [l, updated[i]]),
        );
        setLines((all) => all.map((l) => replacements.get(l) ?? l));
        submitClip(
          { ...reviewing, lines: updated },
          updated.some((l, i) => l === reviewing.lines[i])
            ? "Some lines kept their live wording."
            : "Clip checked on this device.",
        );
      }
      if (d.flushed) readyNow(true);
      if (d.compact !== undefined) fold(d.compact);
      if (d.line) {
        const l = d.line;
        setLines((old) => merge(old, l));
      }
      if (d.started) {
        start(false);
        run(true);
        tell("");
      }
      if (d.stopped) {
        setFinishing(false);
        review(undefined);
        wait(undefined);
        readyNow(false);
        run(false);
        start(false);
        showSheet(false);
        compose(false);
        end(true);
        tell(d.error ?? "");
      }
      if (d.finding) receive(d.finding);
      if (d.key !== undefined && running) capture(d.key);
      if (d.error) {
        if (busy && !waiting && !reviewing && !d.stopped)
          receive(undefined, d.error);
        tell(d.error);
        start(false);
      }
      if (d.notice) tell(d.notice);
      if (d.saved) {
        save(d.saved);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (native && e.key === "Escape" && sheet && !e.repeat) {
        e.preventDefault();
        back();
        return;
      }
      if (
        native ||
        e.repeat ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (["1", "2", "5", "s"].includes(e.key)) {
        e.preventDefault();
        capture(Number(e.key) || 0);
      }
    };
    window.addEventListener("warbler", onNative);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("warbler", onNative);
      window.removeEventListener("keydown", onKey);
    };
  });
  useEffect(() => {
    if (native && running && prefs.save && (lines.length || clips.length))
      host()?.postMessage({ action: "checkpoint", text: notes(lines, clips) });
    if (native && ended && !busy && !sending && prefs.save)
      host()?.postMessage({ action: "save", text: notes(lines, clips) });
    else if (!native && ended && !busy) {
      try {
        localStorage.setItem("warbler.demo", notes(lines, clips));
      } catch {}
    }
  }, [ended, busy, clips, lines, running]);
  function toggle(key: "asked" | "pinned", i: number) {
    setClips((all) =>
      all.map((c, j) =>
        active !== j
          ? c
          : {
              ...c,
              [key]: c[key].includes(i)
                ? c[key].filter((k) => k !== i)
                : [...c[key], i],
            },
      ),
    );
  }
  async function copy(text: string, url?: string) {
    try {
      await copyText(text);
      if (url) host()?.postMessage({ action: "source", url });
      tell(url ? "Copied. Paste into the chat to review." : "Copied.");
    } catch {
      tell("Select the text and copy it manually.");
    }
  }
  function download(text: string) {
    downloadFile(new Blob([text], { type: "text/markdown" }), "warbler.md");
  }
  function grabMinute() {
    setPractice(true);
    setTried(true);
    try {
      localStorage.setItem("warbler.practiced", "yes");
    } catch {}
    animate("hello", 700);
  }
  const found = [
    hasThread ? "T3 Code" : "",
    info.agents.includes("codex") ? "Codex" : "",
    info.agents.includes("opencode") ? "OpenCode" : "",
    models.length ? "Ollama" : "",
  ].filter(Boolean);
  function mascot() {
    return (
      <Bird
        quiet={!motion && !busy && !sending}
        label={
          view === "Practice"
            ? "Grab sample minute"
            : ended || (native && !running)
              ? "Wake Warbler"
              : "Grab last minute"
        }
        grab={() =>
          view === "Practice"
            ? grabMinute()
            : ended || (native && !running)
              ? animate("hello", 700)
              : capture(1)
        }
      />
    );
  }
  useEffect(() => {
    if (!native) return;
    panel.current?.scrollTo(0, 0);
    if (sheet)
      panel.current
        ?.querySelector<HTMLButtonElement>(".wb-back")
        ?.focus({ preventScroll: true });
  }, [native, sheet, asking, active, view, ended]);
  useEffect(() => {
    if (
      !native ||
      !message ||
      !/^(Copied\.|Answer received\.|Clip checked|Used the live|Key removed)/.test(
        message,
      )
    )
      return;
    const id = setTimeout(() => tell(""), 2200);
    return () => clearTimeout(id);
  }, [message, native]);
  const [finishing, setFinishing] = useState(false);
  const ready = !native || running || ended || finishing;
  const hasRange = range.length > 0;
  const split = native ? (current?.replyStart ?? 0) : 0;
  const questions = current?.finding?.questions.map((q, i) => (
    <div key={i} className="wb-question">
      <label>
        <input
          type="checkbox"
          checked={current.asked.includes(i)}
          onChange={() => toggle("asked", i)}
        />
        <span>{q}</span>
      </label>
      <button
        aria-label={"Pin question " + (i + 1)}
        aria-pressed={current.pinned.includes(i)}
        onClick={() => toggle("pinned", i)}
      >
        {current.pinned.includes(i) ? "★" : "☆"}
      </button>
      <button aria-label={"Copy question " + (i + 1)} onClick={() => copy(q)}>
        ⧉
      </button>
    </div>
  ));
  return (
    <main
      id="main"
      className={
        "rf-warbler " +
        (native ? "native " + (compact ? "compact " : "") : "") +
        (motion ||
          ((native ? away : busy || sending)
            ? "away"
            : running
              ? "listening"
              : ""))
      }
    >
      {!native && (
        <aside>
          {mascot()}
          <div className="wb-name" aria-hidden="true">
            Warbler
          </div>
          <p>Ask while everyone’s still here.</p>
          <div className="wb-about">
            Tap the bird for the last minute. Try 2 or 5 on your keyboard to
            read further back. This sample uses scripted replies and leaves your
            mic off.
          </div>
          <a href="https://www.rightfast.studio/warbler">About Warbler →</a>
        </aside>
      )}
      <section
        ref={panel}
        className={
          "wb-panel" + (native && running && !sheet ? " wb-live-panel" : "")
        }
        aria-label="Meeting"
      >
        <header>
          {mascot()}
          <h1>Warbler</h1>
          <div className="wb-time">
            <time>{clock(time)}</time>
            <small className={running && native ? "wb-live" : undefined}>
              {ended
                ? "Ended"
                : native
                  ? running
                    ? speech
                      ? services[speech]
                      : "Recording"
                    : finishing
                      ? "Finishing…"
                      : "Mic off"
                  : "Sample call"}
            </small>
          </div>
          {native && (
            <div className="wb-chrome">
              <button
                aria-label={compact ? "Expand panel" : "Collapse panel"}
                title={compact ? "Expand" : "Collapse"}
                onClick={() =>
                  host()?.postMessage({ action: "compact", value: !compact })
                }
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                >
                  <path
                    d={compact ? "M3 6L8 11L13 6" : "M3 10L8 5L13 10"}
                    stroke="currentColor"
                    fill="none"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
              {running && compact ? (
                <button
                  className="wb-stop"
                  aria-label="Stop recording"
                  title="End call"
                  onClick={() => {
                    host()?.postMessage({ action: "compact", value: false });
                    finish();
                  }}
                >
                  <span />
                </button>
              ) : !running && !starting ? (
                <button
                  aria-label="Close Warbler"
                  title="Close"
                  onClick={() => host()?.postMessage({ action: "close" })}
                >
                  ×
                </button>
              ) : running ? (
                <button className="wb-end" disabled={starting} onClick={finish}>
                  End call
                </button>
              ) : null}
            </div>
          )}
        </header>
        {!ready && view === "Practice" ? (
          <Practice
            captured={practice}
            grabMinute={grabMinute}
            leave={() => setView("")}
          />
        ) : !ready && view === "Connections" ? (
          <Connect
            found={found}
            info={info}
            post={(msg) => host()?.postMessage(msg)}
            close={() => {
              tell("");
              setView("");
            }}
          />
        ) : !ready && view ? (
          <Meetings
            connections={() => setView("Connections")}
            updateInfo={updateInfo}
            post={(msg) => host()?.postMessage(msg)}
            prefs={prefs}
            close={() => setView("")}
            update={(p) => {
              setPrefs(p);
              agree(false);
              try {
                localStorage.setItem("warbler.settings", JSON.stringify(p));
              } catch {
                tell("Settings apply to this call only.");
              }
            }}
            view={view}
          />
        ) : !ready ? (
          <div className="wb-setup wb-intro">
            <div className="wb-nav">
              <button disabled={starting} onClick={() => setView("Meetings")}>
                Meetings
              </button>
              <button
                aria-label="Settings"
                title="Settings"
                disabled={starting}
                onClick={() => {
                  agree(false);
                  setView("Settings");
                }}
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M3 7h4m5 0h9M3 17h9m5 0h4" />
                  <circle cx="9.5" cy="7" r="2.5" />
                  <circle cx="14.5" cy="17" r="2.5" />
                </svg>
              </button>
            </div>
            {!starting && updateInfo && (
              <Updates
                compact
                info={updateInfo}
                post={(msg) => host()?.postMessage(msg)}
              />
            )}
            <h2>Before you listen</h2>
            <div className={tried ? undefined : "wb-tour"}>
              {!tried && (
                <p>Tap the bird for two questions about the last minute.</p>
              )}
              <button
                disabled={starting}
                onClick={() => {
                  agree(false);
                  setPractice(false);
                  setView("Practice");
                }}
              >
                Try a sample call
              </button>
            </div>
            {prefs.input !== "call" && micIssue && (
              <p role="alert">
                {micIssue}{" "}
                <button
                  disabled={starting}
                  onClick={() => {
                    agree(false);
                    setView("Settings");
                  }}
                >
                  Choose audio
                </button>
              </p>
            )}
            {info.keys.some((k) => k !== "claude") && (
              <label className="wb-choice">
                Transcription
                <select
                  disabled={starting}
                  value={speech}
                  onChange={(e) => {
                    setSpeech(e.target.value);
                    agree(false);
                  }}
                >
                  <option value="">Whisper · on this device</option>
                  {info.keys
                    .filter((k) => k !== "claude")
                    .map((k) => (
                      <option key={k} value={k}>
                        {services[k]} · cloud
                      </option>
                    ))}
                </select>
              </label>
            )}
            {speech && (
              <p>
                <strong>
                  {services[speech]} receives audio from the selected inputs
                  throughout this call. API charges apply.
                </strong>{" "}
                Local rechecking is off.
              </p>
            )}
            <p>
              {prefs.input === "mic"
                ? "Warbler will use only your microphone."
                : prefs.input === "call"
                  ? "Warbler hears all computer audio. Your mic stays off."
                  : "Warbler hears your mic and all computer audio."}{" "}
              {!speech && "Whisper runs locally. "}
              {prefs.save ? "Text saves on this device." : "Saving is off."}
              {doubleCheck &&
                " Warbler keeps up to five minutes of audio in memory to double-check clips. Ending the call clears it."}
            </p>
            {openAI || models.length > 0 ? (
              <label className="wb-choice">
                When I grab a clip
                <select
                  disabled={starting}
                  value={provider}
                  onChange={(e) => {
                    chooseProvider(e.target.value);
                    agree(false);
                  }}
                >
                  <option value="">Suggest questions on this device</option>
                  {models.map((m) => (
                    <option key={m} value={"local:" + m}>
                      Ollama · {m}
                    </option>
                  ))}
                  {openAI && (
                    <option value="openai">Research with OpenAI</option>
                  )}
                </select>
                <small>
                  {cloud
                    ? "Each clip goes to OpenAI for web research. API charges apply."
                    : model
                      ? "Ollama reads each clip on this computer."
                      : "Warbler picks two questions from the words in your clip."}
                </small>
              </label>
            ) : null}
            <button
              onClick={() =>
                copy(
                  (speech
                    ? "May I send audio from this call to " +
                      services[speech] +
                      " for transcription"
                    : "May I transcribe this call on my device") +
                    (doubleCheck
                      ? " and keep up to five minutes of audio in memory to check clips"
                      : "") +
                    (prefs.save ? " and save the text here" : "") +
                    (cloud
                      ? " and send selected excerpts to OpenAI for research"
                      : "") +
                    "?",
                )
              }
            >
              Copy a permission request
            </button>
            <label>
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => agree(e.target.checked)}
              />{" "}
              Everyone agreed to this.
            </label>
            <button
              className="wb-go"
              disabled={!consent || starting || info.connecting}
              onClick={() => {
                start(true);
                host()?.postMessage({
                  action: "start",
                  cloud,
                  prefs: { ...prefs, speech, audioConsent: consent },
                });
              }}
            >
              {starting ? "Starting…" : "Start listening"}
            </button>
          </div>
        ) : finishing ? null : (
          <>
            {native && ended && !sheet && (
              <div className="wb-summary">
                <h2>Call ended</h2>
                <span>
                  {saved ||
                    (prefs.save
                      ? "Saving…"
                      : "Saving is off. Copy the record before leaving.")}
                </span>
              </div>
            )}
            <div
              className="wb-tools"
              style={native && sheet ? { display: "none" } : undefined}
            >
              {!native && !ended && (
                <button disabled={time >= 425} onClick={() => run(!running)}>
                  {running
                    ? "Pause sample"
                    : time >= 425
                      ? "Sample finished"
                      : "Play sample"}
                </button>
              )}
              {native && running && <Levels input={prefs.input} />}
              {!native && !ended && (
                <button
                  disabled={starting || (!native && busy)}
                  onClick={finish}
                >
                  End call
                </button>
              )}
              {ended && (
                <>
                  <button onClick={() => copy(notes(lines, clips))}>
                    Copy record
                  </button>
                  {native && saved && (
                    <button
                      onClick={() => host()?.postMessage({ action: "show" })}
                    >
                      Show file
                    </button>
                  )}
                  {!native && (
                    <button onClick={() => download(notes(lines, clips))}>
                      Save .md
                    </button>
                  )}
                  <button
                    disabled={
                      busy || sending || (native && prefs.save && !saved)
                    }
                    onClick={() =>
                      native
                        ? host()?.postMessage({ action: "reset" })
                        : location.reload()
                    }
                  >
                    New call
                  </button>
                </>
              )}
            </div>
            <div
              style={
                native && (sheet || (ended && !showRecord))
                  ? { display: "none" }
                  : undefined
              }
              className="wb-scroll"
              ref={transcript}
              onScroll={(e) => {
                const n = e.currentTarget;
                if (!n.clientHeight) return;
                stick.current =
                  n.scrollHeight - n.clientHeight - n.scrollTop < 35;
                if (native)
                  pauseAt((old) =>
                    stick.current ? undefined : (old ?? lines.length),
                  );
              }}
              tabIndex={0}
              aria-label="Transcript"
            >
              {!lines.length && <p>Listening for speech…</p>}
              {lines.map((l, i) => (
                <button
                  key={l.id ?? i}
                  data-in-clip={(!custom && inClip.has(l.id ?? l)) || undefined}
                  disabled={ended || busy}
                  aria-pressed={
                    hasRange &&
                    Math.min(...range) <= i &&
                    Math.max(...range) >= i
                  }
                  onPointerDown={(e) => {
                    if (e.pointerType === "mouse") drag.current = i;
                  }}
                  onPointerEnter={(e) => {
                    if (
                      e.buttons === 1 &&
                      drag.current !== undefined &&
                      drag.current !== i
                    ) {
                      pick(true);
                      span([drag.current, i]);
                    }
                  }}
                  onClick={() => {
                    pick(true);
                    span(range.length === 1 ? [range[0], i] : [i]);
                  }}
                >
                  <time>{clock(l.t)}</time>
                  <span>
                    <b>{l.who}</b>
                    {l.text}
                  </span>
                </button>
              ))}
            </div>
            {native && !sheet && (
              <div className="wb-shelf">
                {ended && (
                  <button onClick={() => showText(!showRecord)}>
                    {showRecord ? "Hide transcript" : "View transcript"}
                  </button>
                )}
                {pausedAt !== undefined && running && !custom && (
                  <button onClick={follow}>
                    Back to live
                    {lines.length > pausedAt
                      ? " · " + (lines.length - pausedAt)
                      : ""}
                  </button>
                )}
                {current && (
                  <button
                    onClick={() =>
                      openClip(
                        Math.max(
                          0,
                          clips.findIndex((c) =>
                            unread ? c.id === unread : !!c.threadRequest,
                          ),
                        ),
                      )
                    }
                  >
                    {unread
                      ? clips.find((c) => c.id === unread)?.threadFailed
                        ? "Review failed request"
                        : "View reply"
                      : sending
                        ? "Waiting…"
                        : "Clips (" + clips.length + ")"}
                  </button>
                )}
              </div>
            )}
            {!ended && (!sheet || reviewing || custom) && (
              <div className="wb-controls" ref={actions}>
                {reviewing ? (
                  <button
                    onClick={() => {
                      host()?.postMessage({ action: "cancelReview" });
                      submitClip(reviewing, "Used the live transcript.");
                    }}
                  >
                    Use live text now
                  </button>
                ) : custom ? (
                  <>
                    <button onClick={() => capture(0)}>Cancel</button>
                    <button
                      className="wb-go"
                      disabled={!hasRange}
                      onClick={() => capture(-1)}
                    >
                      {hasRange ? "Grab selection" : "Pick a line"}
                    </button>
                  </>
                ) : (
                  <>
                    {[1, 2, 5].map((n) => (
                      <button
                        key={n}
                        className={native && n !== 1 ? "wb-alt" : "wb-go"}
                        disabled={busy}
                        onClick={() => capture(n)}
                      >
                        {native && n === 1 ? "Grab " : ""}
                        {n} min
                      </button>
                    ))}
                    <button
                      aria-label="Pick a span"
                      disabled={busy}
                      onClick={() => capture(0)}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width="21"
                        height="21"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <circle cx="6" cy="6" r="3" />
                        <circle cx="6" cy="18" r="3" />
                        <path d="M8 8L21 21M8 16L21 3" />
                      </svg>
                    </button>
                  </>
                )}
              </div>
            )}
            {custom && (
              <small>
                Choose the first and last lines, or grab a single line.
              </small>
            )}
            {native && running && !sheet && prefs.shortcuts && (
              <small>
                {navigator.platform.includes("Mac")
                  ? "Ctrl + Option"
                  : "Ctrl + Alt"}{" "}
                + 1 / 2 / 5 ·{" "}
                {cloud ? "OpenAI" : model ? "Ollama" : "Local questions"}
              </small>
            )}
            {pins.length > 0 && (!native || (ended && !sheet)) && (
              <details className="wb-pins" open={native || undefined}>
                <summary>Pinned ({pins.length})</summary>
                {pins.map(({ index, i, text }) => (
                  <div key={index + "-" + i}>
                    <button
                      onClick={() => (native ? openClip(index) : choose(index))}
                    >
                      {clock(clips[index].to)} · {text}
                    </button>
                  </div>
                ))}
              </details>
            )}
            {current && (!native || sheet) && (
              <article key={current.id}>
                {native && (
                  <button className="wb-back" onClick={back}>
                    <span aria-hidden="true">←</span>{" "}
                    {asking
                      ? "Back to clip"
                      : ended
                        ? "Call record"
                        : "Back to call"}
                  </button>
                )}
                <div className="wb-history">
                  <select
                    aria-label="Clip history"
                    value={active}
                    onChange={(e) => {
                      if (native) {
                        openClip(Number(e.target.value));
                        return;
                      }
                      choose(Number(e.target.value));
                      requestAnimationFrame(() =>
                        transcript.current
                          ?.querySelector("[data-in-clip]")
                          ?.scrollIntoView({ block: "nearest" }),
                      );
                    }}
                  >
                    {clips.map((c, i) => (
                      <option key={i} value={i}>
                        #{clips.length - i} · {clock(c.from)} – {clock(c.to)}
                      </option>
                    ))}
                  </select>
                  {!native && (
                    <button onClick={() => copy(prompt(current))}>
                      Copy prompt
                    </button>
                  )}
                </div>
                {native && unread && unread !== current.id && (
                  <button
                    className="wb-unread"
                    onClick={() =>
                      openClip(clips.findIndex((c) => c.id === unread))
                    }
                  >
                    View reply
                  </button>
                )}
                {!asking && (
                  <>
                    {current.threadRequest && (
                      <div className="wb-progress">
                        Asking {current.pendingLabel}…{" "}
                        <button
                          onClick={() =>
                            host()?.postMessage({ action: "cancelAsk" })
                          }
                        >
                          Stop waiting
                        </button>
                      </div>
                    )}
                    {current.threadFailed && (
                      <p role="alert">
                        {ended
                          ? "No reply came back before the call ended."
                          : "No reply. Check the destination before sending again."}
                      </p>
                    )}
                    <div aria-live="polite">
                      {current.finding ? (
                        <>
                          {native &&
                            !provider &&
                            !current.threadAnswer &&
                            !current.finding.answer && (
                              <small>Local clip · Suggested questions</small>
                            )}
                          {!current.threadAnswer && current.finding.answer && (
                            <p>
                              {native && !provider ? "Local clip · " : ""}
                              {current.finding.answer}
                            </p>
                          )}
                          {current.threadAnswer && (
                            <p className="wb-return wb-latest">
                              <strong>
                                {current.answerLabel ?? "T3 Code"}
                              </strong>{" "}
                              {current.threadAnswer}
                            </p>
                          )}
                          {current.finding.sources?.map((s, i) => (
                            <button
                              key={i}
                              onClick={() =>
                                host()?.postMessage({
                                  action: "source",
                                  url: s,
                                })
                              }
                            >
                              {new URL(s).hostname} <LinkArrow />
                            </button>
                          ))}
                          {questions?.slice(split)}
                        </>
                      ) : (
                        <p>{current.failed || "Checking the clip…"}</p>
                      )}
                    </div>
                    {native && !ended && !current.threadRequest && (
                      <button
                        className="wb-go wb-inquire"
                        disabled={sending || busy}
                        onClick={() => compose(true)}
                      >
                        {current.threadFailed
                          ? "Try again"
                          : current.threadAnswer
                            ? "Ask again"
                            : "Ask about this clip"}
                      </button>
                    )}
                    {split > 0 && (
                      <details key={split}>
                        <summary>Earlier questions ({split})</summary>
                        {questions?.slice(0, split)}
                      </details>
                    )}
                    {!!current.answers?.length && (
                      <details>
                        <summary>Saved answers</summary>
                        {current.answers.map(({ label, answer }, i) => (
                          <p key={i} className="wb-return">
                            <strong>{label}</strong> {answer}
                          </p>
                        ))}
                      </details>
                    )}
                    <details>
                      <summary>Clipped transcript</summary>
                      <button
                        onClick={() =>
                          copy(current.lines.map(lineText).join("\n"))
                        }
                      >
                        Copy original excerpt
                      </button>
                      {current.lines.map((l, i) => (
                        <p key={i}>
                          {clock(l.t)} {l.who} · {l.text}
                        </p>
                      ))}
                    </details>
                  </>
                )}
                {native && (
                  <div hidden={!asking}>
                    <Ask
                      key={current.id}
                      draftText={drafts[current.id!]}
                      edit={(text) =>
                        setDrafts((old) => ({ ...old, [current.id!]: text }))
                      }
                      clip={current}
                      info={info}
                      models={models}
                      running={running}
                      t3={hasThread}
                      threads={threads}
                      project={project}
                      thread={thread}
                      select={setThread}
                      choosing={choosing}
                      choose={() => {
                        setChoosing(true);
                        host()?.postMessage({ action: "project" });
                      }}
                      post={(msg) => host()?.postMessage(msg)}
                      sending={sending || busy}
                      copy={copy}
                      paste={(answer) => {
                        compose(false);
                        setClips((all) =>
                          all.map((c) =>
                            c.id === current.id
                              ? {
                                  ...c,
                                  answers: [
                                    ...(c.answers ?? []),
                                    { label: "Pasted answer", answer },
                                  ],
                                }
                              : c,
                          ),
                        );
                      }}
                      submit={(data, label) => {
                        compose(false);
                        const requestId = crypto.randomUUID();
                        setClips((all) =>
                          all.map((c) =>
                            c.id === current.id
                              ? {
                                  ...c,
                                  threadRequest: requestId,
                                  threadFailed: false,
                                  pendingLabel: label,
                                }
                              : c,
                          ),
                        );
                        animate(
                          native ? "hello" : "launch",
                          native ? 250 : 950,
                        );
                        host()?.postMessage({
                          ...data,
                          action: data.target === "thread" ? "thread" : "agent",
                          requestId,
                        });
                      }}
                    />
                  </div>
                )}
              </article>
            )}
          </>
        )}
        {!native && (
          <small className="wb-demo">
            Sample call · Mic off · Scripted replies ·{" "}
            <a href="https://www.rightfast.studio/warbler">About</a>
          </small>
        )}
        {!native && previous && !ended && (
          <button className="wb-last" onClick={() => download(previous)}>
            Download previous sample
          </button>
        )}
        {(message || (!native && saved)) && (
          <p
            role="status"
            className={
              native &&
              /^(Answer received|Clip checked|Used the live)/.test(message)
                ? "wb-silent"
                : undefined
            }
          >
            {message || saved}
          </p>
        )}
      </section>
    </main>
  );
}
