import bridge from "../desktop/t3.cjs";
import { attachReply } from "../src/model.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  cues,
  grab,
  sample,
  clock,
  prompt,
  notes,
  merge,
  rehearsal,
} from "../src/model.ts";
import engine from "../desktop/engine.cjs";
test("clip boundaries use the session clock and never include future text", () => {
  for (const m of [1, 2, 5]) {
    const c = grab(sample, 320 - 60 * m, 320);
    assert.deepEqual(
      c.lines,
      sample.filter((l) => l.t >= 320 - 60 * m && l.t <= 320),
    );
    assert.doesNotMatch(prompt(c), /raw counts/);
  }
  assert.equal(clock(3605), "60:05");
  assert.throws(() => grab(sample, 1, 5));
});
test("a single line, updated transcript and checked or pinned questions", () => {
  const c = grab(sample, 312, 312);
  assert.equal(c.lines.length, 1);
  assert.equal(merge([], { ...sample[0], id: "mic" }).length, 1);
  c.finding = rehearsal(c);
  c.pinned = [0];
  c.asked = [0];
  assert.match(notes(sample, [c]), /\[x\] ★ Did both/);
});
test("agent results keep citations and questions separate", () => {
  const r = engine.unpack({
    output: [
      { type: "web_search_call" },
      {
        content: [
          {
            type: "output_text",
            text: "Two groups.\nQ: Why?\nQ: How?",
            annotations: [
              { url: "https://example.org/" },
              { url: "file:///tmp" },
            ],
          },
        ],
      },
    ],
  });
  assert.deepEqual(r, {
    answer: "Two groups.",
    questions: ["Why?", "How?"],
    sources: ["https://example.org/"],
  });
  assert.throws(() => engine.unpack({ output: [] }));
});
test("silence stays off disk and out of the recognizer", async () => {
  assert.equal(
    await engine.transcribe("missing", "missing", Buffer.alloc(2048)),
    "",
  );
  assert.equal(engine.wav(Buffer.alloc(200)).readUInt32LE(40), 200);
});

test("local prompts respond to the selected words without claiming research", () => {
  assert.match(cues(grab(sample, 271, 312)).questions[0], /count/);
  assert.match(cues(grab(sample, 382, 382)).questions[0], /first/);
});
test("cut after a pause, keep uninterrupted speech together and preserve the next turn", () => {
  const voice = Buffer.alloc(160000, 42);
  assert.equal(engine.chunkBytes(voice.subarray(0, 149999)), 0);
  assert.equal(engine.chunkBytes(voice), 160000);
  voice.fill(0, 64000, 73600);
  assert.equal(engine.chunkBytes(voice), 73600);
});
test("Ollama excludes remote models and returns two questions", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.match(url, /^http:\/\/127\.0\.0\.1:11434\/api\//);
    assert.equal(options.redirect, "error");
    if (url.endsWith("/tags"))
      return Response.json({
        models: [
          { name: "bird" },
          { name: "x:cloud" },
          { name: "x", remote_host: "outside" },
        ],
      });
    assert.equal(JSON.parse(options.body).model, "bird");
    return Response.json({
      message: {
        content: JSON.stringify({
          answer: "Unknown",
          questions: ["Why?", "Who?"],
        }),
      },
    });
  });
  assert.deepEqual(await engine.localModels(), ["bird"]);
  assert.equal((await engine.askLocal("bird", "a clip")).answer, "Unknown");
});

test("T3 answers stay with their originating clip and preserve saved questions", () => {
  const c = grab(sample, 271, 312);
  c.finding = cues(c);
  c.pinned = [1];
  c.threadRequest = "abc";
  const result = { answer: "A", questions: ["B?", "C?"] };
  assert.equal(attachReply(c, "def", result), c);
  const attached = attachReply(c, "abc", result);
  assert.equal(attachReply(attached, "abc", result), attached);
  assert.equal(attached.finding.questions.length, 4);
  assert.deepEqual(attached.pinned, [1]);
  assert.match(notes([], [attached]), /T3 Code — A/);
  const packet = JSON.stringify({ output: { requestId: "abc", ...result } });
  assert.deepEqual(bridge.parseReply(packet, "abc"), result);
  assert.throws(() => bridge.parseReply(packet, "other"));
  assert.throws(() =>
    bridge.parseReply(
      '{"output":{"requestId":"abc","answer":"A","questions":[]}}',
      "abc",
    ),
  );
  assert.throws(() =>
    bridge.askThread("t3", {
      thread: "--bad",
      requestId: crypto.randomUUID(),
      text: "clip",
    }),
  );
});
import { unloop } from "../desktop/listener.cjs";
test("only collapse whole sentence loops in one audio frame", () => {
  const s = "We need a migration plan.";
  assert.equal(unloop([s, s, s].join(" ")), s);
  for (const text of [
    "Yes. Yes. Yes.",
    s + " " + s,
    s + " " + s + " " + s + " Wait.",
  ])
    assert.equal(unloop(text), text);
  assert.match(
    cues(grab([{ text: s, t: 0, who: "Call" }], 0, 1)).questions[0],
    /roll back/,
  );
});
