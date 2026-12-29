const { contextBridge, ipcRenderer, webUtils } = require("electron");

// Only a real OS file drop may supply a path. Do not expose webUtils to the page.
window.addEventListener("drop", event => {
  if (!event.isTrusted) return;
  const file = event.dataTransfer?.files[0];
  if (!file) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const path = webUtils.getPathForFile(file);
  if (path) ipcRenderer.send("dropped-project", path);
}, true);

contextBridge.exposeInMainWorld("promeo", {
  playbackProgress: {
    load: key => ipcRenderer.invoke("playback-progress-load", key),
    save: (key, checkpoint) => ipcRenderer.invoke("playback-progress-save", key, checkpoint),
  },
  onFlushPlaybackProgress: flush => {
    ipcRenderer.on("flush-playback-progress", (_event, token) => {
      Promise.resolve().then(flush).catch(() => {}).finally(() => ipcRenderer.send("playback-progress-flushed", token));
    });
  },
  capture: (projectId, releaseId, request) => ipcRenderer.invoke("scene-capture", projectId, releaseId, request),
  currentActor: () => ipcRenderer.invoke("scene-actor"),
  login: () => ipcRenderer.invoke("scene-login"),
  open: () => ipcRenderer.send("choose-project"),
  connectAgent(handler) {
    const token = crypto.randomUUID();
    const receive = (_event, session, id, name, args) => {
      if (session !== token) return;
      try {
        ipcRenderer.send("agent-result", token, id, handler(name, args));
      } catch {
        ipcRenderer.send("agent-result", token, id, {ok:false, error:"Tool call failed."});
      }
    };
    ipcRenderer.on("agent-call", receive);
    ipcRenderer.send("agent-attach", token);
    return () => {
      ipcRenderer.removeListener("agent-call", receive);
      ipcRenderer.send("agent-attach", null);
    };
  },
  convert: url => ipcRenderer.invoke("convert-movie", url),
  onProject(listener) {
    ipcRenderer.on("show-project", (_event, url, name, size) => listener(url, name, size));
    ipcRenderer.send("viewer-ready");
  },
});
