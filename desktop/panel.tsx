import React from "react";
import { createRoot } from "react-dom/client";
import Warbler from "../src/index";
import "../src/style.css";
createRoot(document.getElementById("app")!).render(<Warbler native />);

let stream: MediaStream | undefined, context: AudioContext | undefined;
const post = (msg: object) => (window as any).warbler.postMessage(msg);
function closeMic() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = undefined;
  void context?.close();
  context = undefined;
}
window.addEventListener("warbler", async (e) => {
  const d = (e as CustomEvent).detail;
  if (d.systemInputs) {
    let microphones: { id: string; label: string }[] = [];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      microphones = devices
        .filter(
          (m) =>
            m.kind === "audioinput" &&
            m.deviceId &&
            m.deviceId !== "default" &&
            m.label,
        )
        .map((m) => ({ id: m.deviceId, label: m.label }));
    } catch {}
    window.dispatchEvent(
      new CustomEvent("warbler", { detail: { microphones } }),
    );
  }
  if (d.stopMic) closeMic();
  if (!d.requestMic) return;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        ...(d.device ? { deviceId: { exact: d.device } } : {}),
      },
    });
    stream.getAudioTracks()[0].onended = () => post({ action: "micError" });
    context = new AudioContext({ sampleRate: 16000 });
    await context.audioWorklet.addModule("./mic.js");
    const node = new AudioWorkletNode(context, "warbler-mic");
    node.port.onmessage = (e) => post({ action: "pcm", data: e.data });
    context
      .createMediaStreamSource(stream)
      .connect(node)
      .connect(context.destination);
    await context.resume();
    post({ action: "micReady", cloud: d.cloud });
  } catch (error) {
    closeMic();
    post({
      action: "micError",
      missing:
        error instanceof DOMException &&
        ["OverconstrainedError", "NotFoundError"].includes(error.name),
    });
  }
});
