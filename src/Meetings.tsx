import { Updates, type UpdateInfo } from "./Updates";
import { LinkArrow } from "./arrow";
import { useEffect, useState } from "react";
export const defaults = {
  input: "both",
  device: "",
  save: true,
  precise: false,
  recheck: false,
  shortcuts: true,
};
export type Preferences = typeof defaults;
export function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem("warbler.settings") || "{}");
    return {
      ...defaults,
      device: typeof p.device === "string" ? p.device : "",
      input: ["mic", "call"].includes(p.input) ? p.input : "both",
      save: p.save !== false,
      precise: p.precise === true || p.full === true,
      recheck: p.recheck === true,
      shortcuts: p.shortcuts !== false,
    };
  } catch {
    return defaults;
  }
}
export function Meetings({
  connections,
  updateInfo,
  post,
  close,
  prefs,
  update,
  view,
}: {
  connections: () => void;
  updateInfo?: UpdateInfo;
  post: (msg: Record<string, unknown>) => void;
  close: () => void;
  prefs: Preferences;
  update: (p: Preferences) => void;
  view: string;
}) {
  const [storage, store] = useState(false);
  const [inputs, showInputs] = useState<{ id: string; label: string }[]>([]);
  const [list, setList] = useState<string[]>([]),
    [query, search] = useState(""),
    [directory, dir] = useState("");
  const [record, open] = useState<{ id: string; text: string }>(),
    [confirm, ask] = useState(false);
  useEffect(() => {
    const receive = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d.microphones) showInputs(d.microphones);
      if (d.history) {
        setList(d.history);
        dir(d.dir);
      }
      if (d.record) open(d.record);
    };
    window.addEventListener("warbler", receive);
    if (view === "Settings") post({ action: "inputs" });
    const timer = setTimeout(() => post({ action: "history", query }), 180);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("warbler", receive);
    };
  }, [query]);
  return (
    <div className="wb-files">
      <button
        onClick={() => {
          if (record) {
            open(undefined);
            ask(false);
          } else close();
        }}
      >
        ← {record ? "Meetings" : "Back to setup"}
      </button>
      <h2>{view}</h2>
      {view === "Settings" ? (
        <>
          <nav className="wb-tabs">
            <button aria-pressed={!storage} onClick={() => store(false)}>
              Audio
            </button>
            <button onClick={connections}>Assistants</button>
            <button aria-pressed={storage} onClick={() => store(true)}>
              Storage & updates
            </button>
          </nav>
          {!storage ? (
            <>
              <label>
                Listen to
                <select
                  value={prefs.input}
                  onChange={(e) => update({ ...prefs, input: e.target.value })}
                >
                  <option value="both">Microphone and computer</option>
                  <option value="mic">Microphone only</option>
                  <option value="call">Computer audio only</option>
                </select>
              </label>
              {prefs.input !== "call" && (
                <div>
                  <label>
                    Microphone
                    <select
                      value={prefs.device}
                      onChange={(e) =>
                        update({ ...prefs, device: e.target.value })
                      }
                    >
                      <option value="">System default</option>
                      {prefs.device &&
                        !inputs.some((m) => m.id === prefs.device) && (
                          <option value={prefs.device} disabled>
                            Previously selected mic unavailable
                          </option>
                        )}
                      {inputs.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button onClick={() => post({ action: "inputs" })}>
                    Refresh list
                  </button>
                  {!inputs.length && (
                    <small>
                      Only the system default is available. Some devices appear
                      after you grant access.
                    </small>
                  )}
                </div>
              )}
              <label>
                Speech recognition
                <select
                  value={prefs.precise ? "precise" : "fast"}
                  onChange={(e) =>
                    update({ ...prefs, precise: e.target.value === "precise" })
                  }
                >
                  <option value="fast">Fast · Base</option>
                  <option value="precise">Precise · Small, slower</option>
                </select>
              </label>
              {!prefs.precise && (
                <>
                  <label>
                    <input
                      type="checkbox"
                      checked={prefs.recheck}
                      onChange={(e) =>
                        update({ ...prefs, recheck: e.target.checked })
                      }
                    />{" "}
                    Double-check clips
                  </label>
                  <p>
                    Keep up to five minutes of audio in memory. When you grab a
                    clip, Warbler listens again with the larger model before
                    sending the text. Older lines keep their original wording.
                  </p>
                </>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={prefs.shortcuts}
                  onChange={(e) =>
                    update({ ...prefs, shortcuts: e.target.checked })
                  }
                />{" "}
                Respond to global shortcuts
              </label>
            </>
          ) : (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={prefs.save}
                  onChange={(e) => update({ ...prefs, save: e.target.checked })}
                />{" "}
                Save text during and after calls
              </label>
              <small>
                {prefs.save
                  ? directory
                  : "No crash recovery. Copy your record before closing."}
              </small>
              {updateInfo && <Updates info={updateInfo} post={post} />}
            </>
          )}
          <button className="wb-go" onClick={close}>
            Done
          </button>
        </>
      ) : record ? (
        <>
          <small>{record.id}</small>
          <pre>{record.text}</pre>
          {confirm ? (
            <>
              <p>
                Delete this transcript and all its clips from this computer?
              </p>
              <button onClick={() => ask(false)}>Keep it</button>{" "}
              <button
                onClick={() => {
                  post({ action: "history", remove: record.id, query });
                  open(undefined);
                  ask(false);
                }}
              >
                Delete permanently
              </button>
            </>
          ) : (
            <button onClick={() => ask(true)}>Delete meeting</button>
          )}
        </>
      ) : (
        <>
          <input
            aria-label="Search meetings"
            type="search"
            placeholder="Search transcripts and clips"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {list.map((id) => (
            <button
              key={id}
              className="wb-file"
              onClick={() => post({ action: "history", open: id })}
            >
              {id.slice(0, 10)} · {id.slice(11, 19).replaceAll("-", ":")} UTC{" "}
              <LinkArrow />
            </button>
          ))}
          {!list.length && (
            <p>
              {query
                ? "No matching meetings."
                : "Saved meetings will appear here."}
            </p>
          )}
        </>
      )}
    </div>
  );
}
export function Levels({ input }: { input: string }) {
  const [levels, set] = useState<Record<string, { peak: number; at: number }>>(
    {},
  );
  useEffect(() => {
    const receive = (e: Event) => {
      const m = (e as CustomEvent).detail.meter;
      if (m)
        set((prev) => ({ ...prev, [m.who]: { peak: m.peak, at: Date.now() } }));
    };
    window.addEventListener("warbler", receive);
    const id = setInterval(
      () =>
        set((prev) =>
          Object.fromEntries(
            Object.entries(prev).filter(([, m]) => Date.now() - m.at < 1200),
          ),
        ),
      600,
    );
    return () => {
      window.removeEventListener("warbler", receive);
      clearInterval(id);
    };
  }, []);
  return (
    <span className="wb-levels">
      {(input === "both"
        ? ["Mic", "Call"]
        : [input === "mic" ? "Mic" : "Call"]
      ).map((key) => (
        <label key={key}>
          {key}
          <meter
            min="0"
            max="1"
            value={Math.sqrt((levels[key]?.peak ?? 0) / 32768)}
          />
          <small>
            {!levels[key]
              ? "Waiting"
              : levels[key].peak < 250
                ? "Quiet"
                : "Signal"}
          </small>
        </label>
      ))}
    </span>
  );
}
