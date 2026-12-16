const { wav } = require("./engine.cjs");
const WebSocket = require("ws");
const providers = ["eleven", "deepgram", "openai"];
function speech(provider, key, Socket = WebSocket) {
  if (!key || !providers.includes(provider))
    throw Error("Missing speech connection");
  const sockets = new Map();
  const controller = new AbortController();
  function stream(who, pcm) {
    return new Promise((resolve, reject) => {
      let channel = sockets.get(who);
      if (!channel) {
        const ws = new Socket(
          "wss://api.elevenlabs.io/v1/speech-to-text/realtime?model_id=scribe_v2_realtime&audio_format=pcm_16000&commit_strategy=manual",
          {
            headers: { "xi-api-key": key },
            handshakeTimeout: 8000,
            maxPayload: 1048576,
          },
        );
        channel = { ws };
        sockets.set(who, channel);
        const fail = () => {
          sockets.delete(who);
          channel.finish?.();
          ws.terminate();
        };
        ws.on("error", fail);
        ws.on("close", () => {
          if (sockets.get(who) === channel) sockets.delete(who);
          channel.finish?.();
        });
        ws.on("message", (raw) => {
          try {
            const m = JSON.parse(raw.toString());
            if (m.message_type === "session_started") {
              channel.ready = true;
              channel.send?.();
            } else if (m.message_type === "committed_transcript")
              channel.finish?.(m.text);
            else if (m.message_type !== "partial_transcript") fail();
          } catch {
            fail();
          }
        });
      }
      const timer = setTimeout(() => {
        channel.finish();
        channel.ws.terminate();
      }, 15000);
      channel.finish = (text) => {
        clearTimeout(timer);
        channel.finish = channel.send = null;
        typeof text === "string"
          ? resolve(text)
          : reject(Error("Transcription interrupted"));
      };
      channel.send = () => {
        channel.ws.send(
          JSON.stringify({
            message_type: "input_audio_chunk",
            audio_base_64: pcm.toString("base64"),
            commit: true,
            sample_rate: 16000,
          }),
        );
        channel.send = null;
      };
      if (channel.ready) channel.send();
    });
  }
  return {
    async read(pcm, who) {
      if (controller.signal.aborted) throw Error("Closed");
      let i = 0;
      for (
        ;
        i + 1 < pcm.length && Math.abs(pcm.readInt16LE(i)) < 250;
        i += 2
      ) {}
      if (i + 1 >= pcm.length) return "";
      pcm = pcm.subarray(0, pcm.length & ~1);
      if (provider === "eleven") return stream(who, pcm);
      const open = provider === "openai";
      let body = wav(pcm);
      if (open) {
        const form = new FormData();
        form.set("model", "gpt-transcribe");
        form.set("file", new Blob([body], { type: "audio/wav" }), "speech.wav");
        body = form;
      }
      const response = await fetch(
        open
          ? "https://api.openai.com/v1/audio/transcriptions"
          : "https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true",
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15000),
          ]),
          headers: open
            ? { Authorization: "Bearer " + key }
            : { Authorization: "Token " + key, "Content-Type": "audio/wav" },
          body,
        },
      );
      if (!response.ok) throw Error("Transcription failed");
      const result = await response.json();
      const text = open
        ? result.text
        : result.results.channels[0].alternatives[0].transcript;
      if (typeof text !== "string") throw Error("Missing transcript");
      return text;
    },
    close() {
      controller.abort();
      for (const { ws } of sockets.values()) ws.terminate();
      sockets.clear();
    },
  };
}
module.exports = { providers, speech };
