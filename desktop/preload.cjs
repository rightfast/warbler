const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("warbler", {
  postMessage: (msg) => ipcRenderer.send("command", msg),
});
ipcRenderer.on("event", (_, detail) =>
  window.dispatchEvent(new CustomEvent("warbler", { detail })),
);
