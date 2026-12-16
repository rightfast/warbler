// Per-call memory only. Never retain audio when the setting is off.
function reviewBuffer(open, now = Date.now) {
  const frames = new Map();
  let active,
    closed = false;
  function expire() {
    const cutoff = now() - 300000;
    for (const [id, frame] of frames) {
      if (frame.at > cutoff) continue;
      frame.pcm.fill(0);
      frames.delete(id);
    }
  }
  const timer = setInterval(expire, 1000);
  timer.unref();
  function cancel() {
    const job = active;
    active = undefined;
    job?.worker.close();
  }
  return {
    remember(id, pcm, at) {
      if (!closed && at > now() - 300000)
        frames.set(id, { pcm: Buffer.from(pcm), at });
    },
    async check(ids, progress) {
      if (
        closed ||
        active ||
        !Array.isArray(ids) ||
        !ids.length ||
        ids.length > 600
      )
        return {};
      expire();
      const job = (active = { worker: open() });
      const words = {};
      try {
        for (const [i, id] of ids.entries()) {
          const frame = frames.get(id);
          if (!frame) continue;
          progress(i + 1, ids.length);
          const text = await job.worker.read(frame.pcm);
          if (active !== job) return {};
          if (text) words[id] = text;
        }
        return words;
      } finally {
        if (active === job) cancel();
      }
    },
    cancel,
    close() {
      closed = true;
      clearInterval(timer);
      cancel();
      for (const frame of frames.values()) frame.pcm.fill(0);
      frames.clear();
    },
  };
}
module.exports = { reviewBuffer };
