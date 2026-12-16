import test from "node:test";
import assert from "node:assert/strict";
import { reviewBuffer } from "../desktop/recheck.cjs";

test("only selected, recent lines are decoded, then audio is cleared", async () => {
  let now = 0,
    seen = [];
  const buffer = reviewBuffer(
    () => ({
      read: async (pcm) => {
        seen.push(pcm);
        return String(pcm[0]);
      },
      close() {},
    }),
    () => now,
  );
  buffer.remember("1", Buffer.from([1]), now);
  now = 300000;
  buffer.remember("2", Buffer.from([2]), now);
  buffer.remember("3", Buffer.from([3]), now);
  assert.deepEqual(await buffer.check(["1", "3"], () => {}), { 3: "3" });
  assert.equal(seen.length, 1);
  buffer.close();
  assert.equal(seen[0][0], 0);
  assert.deepEqual(await buffer.check(["2"], () => {}), {});
});
test("skipping discards a late response and stops the second listener", async () => {
  let finish;
  const buffer = reviewBuffer(() => ({
    read: () => new Promise((resolve) => (finish = resolve)),
    close() {
      finish("late");
    },
  }));
  buffer.remember("1", Buffer.from([1]), Date.now());
  const result = buffer.check(["1"], () => {});
  buffer.cancel();
  assert.deepEqual(await result, {});
  buffer.close();
});
