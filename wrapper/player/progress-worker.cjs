const { closeSync, mkdirSync, openSync } = require("node:fs");
const { dirname } = require("node:path");
const { parentPort, workerData } = require("node:worker_threads");

const store = import("./progress/progress-sqlite.js").then(
  ({ createSQLitePlaybackProgressStore }) => {
    mkdirSync(dirname(workerData), { recursive: true, mode: 0o700 });
    closeSync(openSync(workerData, "a", 0o600));
    return createSQLitePlaybackProgressStore(workerData);
  },
);
// A storage initialization failure still allows playback.
void store.catch(() => {});
parentPort.on("message", async ({ id, command, key, value }) => {
  try {
    const db = await store;
    const result =
      command === "load" ? await db.load(key) : await db.save(key, value);
    parentPort.postMessage({ id, value: result });
  } catch {
    parentPort.postMessage({ id, failed: true });
  }
});
