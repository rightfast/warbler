class Mic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pcm = new Int16Array(1600);
    this.offset = 0;
  }
  process(inputs) {
    const data = inputs[0]?.[0];
    if (data)
      for (const value of data) {
        this.pcm[this.offset++] = Math.max(
          -32768,
          Math.min(32767, Math.round(value * 32767)),
        );
        if (this.offset === 1600) {
          this.port.postMessage(this.pcm.buffer);
          this.offset = 0;
        }
      }
    return true;
  }
}
registerProcessor("warbler-mic", Mic);
