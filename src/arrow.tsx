// Some mobile fonts substitute an emoji for the diagonal arrow character.
export function LinkArrow() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="1em"
      height="1em"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      style={{
        display: "inline-block",
        verticalAlign: "-0.12em",
        flexShrink: 0,
      }}
    >
      <path d="M4 16 16 4M5 4h11v11" />
    </svg>
  );
}
