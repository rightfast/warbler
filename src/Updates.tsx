export type UpdateInfo = {
  version: string;
  next?: string;
  enabled: boolean;
  state:
    | "idle"
    | "checking"
    | "current"
    | "downloading"
    | "failed"
    | "manual"
    | "ready";
};
export function Updates({
  info,
  post,
  compact = false,
}: {
  info: UpdateInfo;
  post: (msg: Record<string, unknown>) => void;
  compact?: boolean;
}) {
  const { state, enabled, next, version } = info;
  const available = state === "manual" || state === "ready";
  if (compact && !available) return null;
  const label = {
    idle: "",
    checking: "Checking for updates…",
    current: "You’re up to date.",
    downloading: "Downloading Warbler " + next + "…",
    failed: "Couldn’t verify an update. Try again later.",
    manual: "Warbler " + next + " is available.",
    ready: "Warbler " + next + " is ready.",
  }[state];
  return (
    <div className="wb-update">
      {!compact && (
        <>
          <h3>Warbler {version}</h3>
          <label>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) =>
                post({ action: "automatic", value: e.target.checked })
              }
            />{" "}
            Check GitHub and download updates automatically
          </label>
        </>
      )}
      <span role="status">{label}</span>
      {available ? (
        <button onClick={() => post({ action: "installUpdate" })}>
          {state === "ready" ? "Restart and update" : "Open downloads"}
        </button>
      ) : (
        state !== "downloading" &&
        state !== "checking" && (
          <button onClick={() => post({ action: "checkUpdate" })}>
            Check for updates
          </button>
        )
      )}
    </div>
  );
}
