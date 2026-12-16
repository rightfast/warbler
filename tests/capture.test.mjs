import test from "node:test";
import assert from "node:assert/strict";
import engine from "../desktop/engine.cjs";

const audio = Buffer.alloc(560131, 44);
audio.fill(0, 64000, 80000);
audio.fill(0, 241510, 355500);
for (const width of [321, 3200, 32768, audio.length]) {
  test(`capture preserves phrase boundaries and timestamps at ${width} bytes`, () => {
    const buffer = engine.captureBuffer();
    let pending = Buffer.alloc(0);
    const actual = [],
      expected = [];
    for (let i = 0; i < audio.length; i += width) {
      const packet = audio.subarray(i, i + width);
      pending = Buffer.concat([pending, packet]);
      let size;
      while ((size = engine.chunkBytes(pending))) {
        expected.push([pending.subarray(0, size), pending.length]);
        pending = pending.subarray(size);
      }
      buffer.push(packet, (pcm, age) => actual.push([pcm, age]));
    }
    assert.deepEqual(buffer.drain(), pending);
    assert.deepEqual(actual, expected);
    assert.equal(buffer.drain().length, 0);
  });
}
