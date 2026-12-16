import { clock, cues, grab, sample } from "./model";
const minute = grab(sample, 260, 320);
const suggestions = cues(minute);
export function Practice({
  captured,
  grabMinute,
  leave,
}: {
  captured: boolean;
  grabMinute: () => void;
  leave: () => void;
}) {
  return (
    <div className="wb-files wb-practice">
      {!captured && <button onClick={leave}>← Back to setup</button>}
      <h2>{captured ? "The last minute" : "Try a sample call"}</h2>
      <small>Made-up conversation. Your mic stays off.</small>
      {!captured ? (
        <>
          {minute.lines.map((l) => (
            <p key={l.t}>
              <strong>
                {clock(l.t)} · {l.who}
              </strong>{" "}
              {l.text}
            </p>
          ))}
          <button className="wb-go" onClick={grabMinute}>
            Grab the last minute
          </button>
          <small>You can also tap the bird.</small>
        </>
      ) : (
        <>
          <p>“Just the people who finished setup.”</p>
          <strong>Two questions to ask now</strong>
          {suggestions.questions.map((q) => (
            <label key={q}>
              <input type="checkbox" /> {q}
            </label>
          ))}
          <button className="wb-go" onClick={leave}>
            Back to setup
          </button>
        </>
      )}
    </div>
  );
}
