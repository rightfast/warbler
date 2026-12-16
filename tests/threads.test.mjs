import { test } from "node:test";
import assert from "node:assert/strict";
import engine from "../desktop/engine.cjs";

test("Whisper avoids worker contention on small Macs", () => {
  for (const cores of [1, 2, 3, 4])
    assert.equal(engine.speechThreads("darwin", cores), 1);
  assert.equal(engine.speechThreads("darwin", 8), 4);
  assert.equal(engine.speechThreads("linux", 2), 2);
  assert.equal(engine.speechThreads("linux", 12), 4);
});
