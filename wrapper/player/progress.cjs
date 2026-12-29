const { randomUUID } = require("node:crypto");
const { join } = require("node:path");
const { Worker } = require("node:worker_threads");

function installProgress(app, ipcMain, fromViewer) {
  const worker = new Worker(join(__dirname, "progress-worker.cjs"), {
    workerData: join(app.getPath("userData"), "playback-progress.sqlite"),
  });
  const requests = new Map();
  const drains = new Map();
  let workerAvailable = true;
  worker.on("message", ({ id, value, failed }) => {
    const request = requests.get(id);
    if (!request) return;
    requests.delete(id);
    if (failed)
      request.reject(new Error("Local playback progress is unavailable."));
    else request.resolve(value);
  });
  const lost = () => {
    workerAvailable = false;
    for (const request of requests.values())
      request.reject(new Error("Local playback progress is unavailable."));
    requests.clear();
  };
  worker.on("error", lost);
  worker.on("exit", lost);
  worker.unref();
  function request(event, command, key, value) {
    if (!fromViewer(event) || !workerAvailable)
      throw new Error("Local playback progress is unavailable.");
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      requests.set(id, { resolve, reject });
      try {
        worker.postMessage({ id, command, key, value });
      } catch (error) {
        requests.delete(id);
        reject(error);
      }
    });
  }
  ipcMain.handle("playback-progress-load", (event, key) =>
    request(event, "load", key),
  );
  ipcMain.handle("playback-progress-save", (event, key, value) =>
    request(event, "save", key, value),
  );
  ipcMain.on("playback-progress-flushed", (event, token) => {
    if (fromViewer(event)) drains.get(token)?.();
  });

  return function bindClose(window) {
    let closing = false;
    let released = false;
    window.on("close", (event) => {
      if (released || window.webContents.isDestroyed()) return;
      event.preventDefault();
      if (closing) return;
      closing = true;
      const token = randomUUID();
      const finish = () => {
        clearTimeout(timeout);
        drains.delete(token);
        released = true;
        if (!window.isDestroyed()) window.close();
      };
      const timeout = setTimeout(finish, 900);
      drains.set(token, finish);
      window.webContents.send("flush-playback-progress", token);
    });
  };
}
module.exports = { installProgress };
