import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { availableParallelism } from "node:os";
import engine from "../desktop/engine.cjs";
import { listener } from "../desktop/listener.cjs";
const root = resolve(".local/warbler");
const bin = join(root, "build/bin/warbler-listener");
const cli = join(root, "build/bin/whisper-cli");
const model = join(root, "ggml-base.en-q5_1.bin");
const wav = readFileSync(join(root, "whisper.cpp-1.8.3/samples/jfk.wav"));
const pcm = wav.subarray(wav.indexOf("data") + 8);
const first = pcm.subarray(0, 160000);
let failed = 0;
async function measure(run) {
  const t = performance.now();
  const text = await run();
  assert.match(text, /Americans/i);
  return Math.round(performance.now() - t);
}
console.log("Speech CPU budget", {
  available: availableParallelism(),
  workers: engine.speechThreads(),
});
const cold = [];
for (let i = 0; i < 3; i++)
  cold.push(await measure(() => engine.transcribe(cli, model, first)));
const worker = listener(bin, cli, model, () => failed++);
try {
  const start = await measure(() => worker.read(first));
  assert.equal(await worker.read(Buffer.alloc(48000)), "");
  const last = await worker.read(pcm.subarray(-160000));
  assert.match(last, /country/i);
  assert.doesNotMatch(last, /Americans/i);
  const warm = [];
  for (let i = 0; i < 3; i++)
    warm.push(await measure(() => worker.read(first)));
  assert.equal(failed, 0);
  console.log("5s speech fixture (ms)", { cold, start, warm });
} finally {
  worker.close();
}
const broken = listener(bin + "-missing", cli, model, () => failed++);
try {
  await measure(() => broken.read(first));
  assert.equal(failed, 1);
} finally {
  broken.close();
}
