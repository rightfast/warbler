const { spawn } = require("node:child_process");
const { transcribe, speechThreads } = require("./engine.cjs");

// Whisper occasionally loops one complete sentence inside a single short frame.
function unloop(text) {
  const sentence = text.match(/^[^.!?]+[.!?]/)?.[0];
  if (!sentence || sentence.split(/\s+/).length < 5) return text;
  const words = text.split(sentence);
  return words.length >= 4 && words.every((s) => !s.trim()) ? sentence : text;
}
// main.cjs serializes both inputs. Keep exactly one frame in flight per call.
function listener(binary, cli, model, onFallback, full = false) {
  const child = spawn(binary, full ? [model, "full"] : [model], {
    stdio: ["pipe", "pipe", "ignore"],
    env: {
      ...process.env,
      OPENAI_API_KEY: "",
      WARBLER_THREADS: String(speechThreads()),
    },
  });
  let pending,
    failed = false,
    closed = false,
    bytes = Buffer.alloc(0);
  function retire() {
    if (failed) return;
    failed = true;
    child.kill();
    if (pending) {
      clearTimeout(pending.timer);
      pending.reject(Error("Listener unavailable"));
      pending = undefined;
    }
    if (!closed) onFallback();
  }
  child.on("error", retire);
  child.on("exit", retire);
  child.stdin.on("error", retire);
  child.stdout.on("error", retire);
  child.stdout.on("data", (data) => {
    if (!pending) return retire();
    bytes = Buffer.concat([bytes, data]);
    if (bytes.length < 4) return;
    const length = bytes.readUInt32LE();
    if (length > 65536 || bytes.length > 4 + length) return retire();
    if (bytes.length !== 4 + length) return;
    clearTimeout(pending.timer);
    pending.resolve(unloop(bytes.toString("utf8", 4).trim()));
    pending = undefined;
    bytes = Buffer.alloc(0);
  });
  return {
    async read(pcm) {
      if (closed || pending) throw Error("Invalid listener state");
      pcm = pcm.subarray(0, pcm.length - (pcm.length % 2));
      if (pcm.length > 160000) throw Error("Audio frame too large");
      let i = 0;
      while (i < pcm.length && Math.abs(pcm.readInt16LE(i)) < 250) i += 2;
      if (i === pcm.length) return "";
      if (!failed) {
        try {
          const header = Buffer.alloc(4);
          header.writeUInt32LE(pcm.length);
          return await new Promise((resolve, reject) => {
            pending = { resolve, reject, timer: setTimeout(retire, 30000) };
            child.stdin.write(Buffer.concat([header, pcm]));
          });
        } catch {
          retire();
        }
      }
      if (closed) throw Error("Listener closed");
      return unloop(await transcribe(cli, model, pcm, full));
    },
    close() {
      closed = true;
      retire();
    },
  };
}
module.exports = { listener, unloop };
