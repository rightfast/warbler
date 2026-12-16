import { useEffect, useState } from "react";

export function QuestionActions({
  number,
  pinned,
  pin,
  copy,
}: {
  number: number;
  pinned: boolean;
  pin: () => void;
  copy: () => Promise<boolean>;
}) {
  const [copied, setCopied] = useState(0);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(0), 1700);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <>
      <button
        title={pinned ? "Unpin question" : "Pin question"}
        aria-label={"Pin question " + number}
        aria-pressed={pinned}
        onClick={pin}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path
            fill={pinned ? "currentColor" : "none"}
            d="M7 3h10l-1 8 3 3v1H5v-1l3-3z"
          />
          <path d="M12 15v6" />
        </svg>
      </button>
      <button
        title={copied ? "Copied" : "Copy question"}
        aria-label={"Copy question " + number}
        onClick={async () => {
          if (await copy()) setCopied((n) => n + 1);
        }}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24">
          {copied ? (
            <path d="m4 12 5 5L20 6" />
          ) : (
            <>
              <rect x="8" y="8" width="12" height="13" rx="2" />
              <path d="M5 16H4a1 1 0 0 1-1-1V5a2 2 0 0 1 2-2h10a1 1 0 0 1 1 1v1" />
            </>
          )}
        </svg>
      </button>
    </>
  );
}
