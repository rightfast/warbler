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
type Bridge = { postMessage: (msg: Record<string, unknown>) => void };
type EventData = {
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
  const [hasThread, setThreadAvailable] = useState(false);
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
  const doubleCheck = native && prefs.recheck && !prefs.precise;
  const busy =
    !!reviewing ||
    !!waiting ||
    (!!clips[0] && !clips[0].finding && !clips[0].failed);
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
    if (node && !custom && stick.current) node.scrollTop = node.scrollHeight;
  }, [lines, custom]);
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
      wait({ minutes, at: time });
      animate("launch", 950);
      tell("Catching the last words…");
      host()?.postMessage({ action: "flush" });
      return;
    }
    if (minutes === 0) {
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
      if (at === undefined) animate("launch", 950);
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
    choose(0);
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
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => animate("landing", 1350), 850);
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
      if (d.models) setModels(d.models);
      if (d.openAI) setOpenAI(true);
      if (d.choosing !== undefined) setChoosing(d.choosing);
      if (d.threads) {
        setThread("");
        setThreads(d.threads);
        setProject(d.project ?? "");
      }
      if (d.t3) setThreadAvailable(true);
      if (d.reply) {
        const { requestId, finding } = d.reply;
        setClips((all) => all.map((c) => attachReply(c, requestId, finding)));
        animate(finding ? "landing" : "", 1350);
        tell(
          finding ? "T3 answered." : "Check the thread before trying again.",
        );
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
        review(undefined);
        wait(undefined);
        readyNow(false);
        run(false);
        start(false);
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
    if (native && ended && !busy && prefs.save)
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
  function mascot() {
    return (
      <Bird
        quiet={!motion && !busy && !sending}
        label={
          ended || (native && !running) ? "Wake Warbler" : "Grab last minute"
        }
        grab={() =>
          ended || (native && !running) ? animate("hello", 700) : capture(1)
        }
      />
    );
  }
  const ready = !native || running || ended;
  const hasRange = range.length > 0;
  return (
    <main
      id="main"
      className={
        "rf-warbler " +
        (native ? "native " + (compact ? "compact " : "") : "") +
        (motion || (busy || sending ? "away" : running ? "listening" : ""))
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
          <a href="https://rightfast.studio/work/warbler">About Warbler →</a>
        </aside>
      )}
      <section className="wb-panel" aria-label="Meeting">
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
                    ? "Recording"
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
              {running ? (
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
              ) : (
                <button
                  aria-label="Close Warbler"
                  title="Close"
                  onClick={() => host()?.postMessage({ action: "close" })}
                >
                  ×
                </button>
              )}
            </div>
          )}
        </header>
        {!ready && view ? (
          <Meetings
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
          <div className="wb-setup">
            <div className="wb-nav">
              <button disabled={starting} onClick={() => setView("Meetings")}>
                Meetings
              </button>
              <button disabled={starting} onClick={() => setView("Settings")}>
                Settings
              </button>
            </div>
            <h2>Before you listen</h2>
            <p>
              {prefs.input === "mic"
                ? "Warbler will use only your microphone."
                : prefs.input === "call"
                  ? "Warbler hears all computer audio. Your mic stays off."
                  : "Warbler hears your mic and all computer audio."}{" "}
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
                      : "Warbler uses keywords to pick two questions. Your transcript stays here."}
                </small>
              </label>
            ) : (
              <div className="wb-local">
                <strong>On this device</strong>
                <p>
                  Click the bird for two questions about the last minute. Check
                  names and numbers before sharing.
                </p>
              </div>
            )}
            <button
              onClick={() =>
                copy(
                  "May I transcribe this call on my device" +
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
              Copy a message to ask permission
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
              disabled={!consent || starting}
              onClick={() => {
                start(true);
                host()?.postMessage({ action: "start", cloud, prefs });
              }}
            >
              {starting ? "Starting…" : "Start listening"}
            </button>
          </div>
        ) : (
          <>
            <div className="wb-tools">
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
              {!ended && (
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
              className="wb-scroll"
              ref={transcript}
              onScroll={(e) => {
                const n = e.currentTarget;
                stick.current =
                  n.scrollHeight - n.clientHeight - n.scrollTop < 35;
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
            {!ended && (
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
                        className="wb-go"
                        disabled={busy}
                        onClick={() => capture(n)}
                      >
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
            {native && running && prefs.shortcuts && (
              <small>
                {navigator.platform.includes("Mac")
                  ? "Ctrl + Option"
                  : "Ctrl + Alt"}{" "}
                + 1 / 2 / 5 ·{" "}
                {cloud ? "OpenAI" : model ? "Ollama" : "Local questions"}
              </small>
            )}
            {pins.length > 0 && (
              <details className="wb-pins">
                <summary>Pinned ({pins.length})</summary>
                {pins.map(({ index, i, text }) => (
                  <div key={index + "-" + i}>
                    <button onClick={() => choose(index)}>
                      {clock(clips[index].to)} · {text}
                    </button>
                  </div>
                ))}
              </details>
            )}
            {current && (
              <article>
                <div className="wb-history">
                  <select
                    aria-label="Clip history"
                    value={active}
                    onChange={(e) => {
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
                  <button onClick={() => copy(prompt(current))}>
                    Copy prompt
                  </button>
                </div>
                {native &&
                  hasThread &&
                  running &&
                  !current.threadAnswer &&
                  (current.finding || current.failed) && (
                    <details className="wb-share wb-thread" key={current.id}>
                      <summary>
                        {current.threadRequest
                          ? "Waiting for T3…"
                          : "Ask T3 Code"}
                      </summary>
                      <p>
                        Pick a dedicated thread. Its tools stay enabled and its
                        provider can keep the text. Ask the group before
                        sending.
                      </p>
                      <button
                        disabled={sending || choosing}
                        onClick={() => {
                          setChoosing(true);
                          host()?.postMessage({ action: "project" });
                        }}
                      >
                        {choosing
                          ? "Looking for threads…"
                          : project
                            ? "Change project"
                            : "Choose a T3 project"}
                      </button>
                      {threads?.length ? (
                        <label>
                          Thread in {project}
                          <select
                            aria-label="T3 thread"
                            disabled={sending || choosing}
                            value={thread}
                            onChange={(e) => setThread(e.target.value)}
                          >
                            <option value="">Choose a thread</option>
                            {threads.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.title} · {t.model} · {t.mode}
                              </option>
                            ))}
                          </select>
                          <small>
                            {threads.find((t) => t.id === thread)?.mode ===
                            "full-access"
                              ? "Full access. This agent can run commands without asking."
                              : ""}
                          </small>
                        </label>
                      ) : (
                        threads && (
                          <p>
                            No idle threads found. Open a dedicated thread in T3
                            and choose the project again.
                          </p>
                        )
                      )}
                      <label>
                        Review the excerpt
                        <textarea
                          rows={4}
                          maxLength={24000}
                          defaultValue={current.lines.map(lineText).join("\n")}
                          disabled={sending}
                        />
                      </label>
                      {current.threadFailed && (
                        <p role="alert">
                          No answer came back. Check T3 before sending again.
                        </p>
                      )}
                      <button
                        className="wb-go"
                        disabled={
                          sending ||
                          choosing ||
                          !/^[a-zA-Z0-9][a-zA-Z0-9:_-]{0,199}$/.test(thread)
                        }
                        onClick={(e) => {
                          const text = e.currentTarget
                            .closest("details")
                            ?.querySelector("textarea")
                            ?.value.trim();
                          if (!text || text.length > 24000) {
                            tell("Choose a shorter passage with speech.");
                            return;
                          }
                          const requestId = crypto.randomUUID();
                          setClips((all) =>
                            all.map((c) =>
                              c.id === current.id
                                ? {
                                    ...c,
                                    threadRequest: requestId,
                                    threadFailed: false,
                                  }
                                : c,
                            ),
                          );
                          animate("launch", 950);
                          tell("");
                          host()?.postMessage({
                            action: "thread",
                            thread,
                            requestId,
                            text,
                          });
                        }}
                      >
                        Send excerpt to T3
                      </button>
                    </details>
                  )}
                {native && (
                  <details className="wb-share">
                    <summary>Ask another assistant</summary>
                    <p>
                      Copy this clip and its prompt, then paste into T3 Code or
                      a chat. Check with the group before sharing.
                    </p>
                    <button
                      onClick={() =>
                        copy(prompt(current), "https://chatgpt.com/")
                      }
                    >
                      Copy & open ChatGPT <LinkArrow />
                    </button>
                    <button
                      onClick={() =>
                        copy(prompt(current), "https://claude.ai/new")
                      }
                    >
                      Copy & open Claude <LinkArrow />
                    </button>
                  </details>
                )}
                <div aria-live="polite">
                  {current.finding ? (
                    <>
                      {native && !provider && (
                        <small>Local clip · Suggested questions</small>
                      )}
                      {current.finding.answer && (
                        <p>{current.finding.answer}</p>
                      )}
                      {current.threadAnswer && (
                        <p className="wb-return">
                          <strong>T3 Code</strong> {current.threadAnswer}
                        </p>
                      )}
                      {current.finding.sources?.map((s, i) => (
                        <button
                          key={i}
                          onClick={() =>
                            host()?.postMessage({ action: "source", url: s })
                          }
                        >
                          {new URL(s).hostname} <LinkArrow />
                        </button>
                      ))}
                      {current.finding.questions.map((q, i) => (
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
                          <button
                            aria-label={"Copy question " + (i + 1)}
                            onClick={() => copy(q)}
                          >
                            ⧉
                          </button>
                        </div>
                      ))}
                    </>
                  ) : (
                    <p>{current.failed || "Checking the clip…"}</p>
                  )}
                </div>
                <details>
                  <summary>Clipped transcript</summary>
                  <button
                    onClick={() => copy(current.lines.map(lineText).join("\n"))}
                  >
                    Copy excerpt
                  </button>
                  {current.lines.map((l, i) => (
                    <p key={i}>
                      {clock(l.t)} {l.who} · {l.text}
                    </p>
                  ))}
                </details>
              </article>
            )}
          </>
        )}
        {!native && (
          <small className="wb-demo">
            Sample call · Mic off · Scripted replies ·{" "}
            <a href="https://rightfast.studio/work/warbler">About</a>
          </small>
        )}
        {!native && previous && !ended && (
          <button className="wb-last" onClick={() => download(previous)}>
            Download previous sample
          </button>
        )}
        {(message || saved) && <p role="status">{message || saved}</p>}
      </section>
    </main>
  );
}
