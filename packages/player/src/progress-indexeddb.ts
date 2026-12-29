import {
  compareProgress,
  encodeProgressKey,
  PLAYBACK_PROGRESS_MAX_BYTES,
  validPlaybackProgress,
  type PlaybackProgress,
  type PlaybackProgressKey,
  type PlaybackProgressStore,
} from "./progress.js";

export function createIndexedDBPlaybackProgressStore(
  databaseName = "promeo-playback-progress",
): PlaybackProgressStore {
  let connection: Promise<IDBDatabase> | undefined;
  function open() {
    return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("checkpoints");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          connection = undefined;
        };
        resolve(db);
      };
    }).catch((error) => {
      connection = undefined;
      throw error;
    }));
  }

  async function load(
    key: PlaybackProgressKey,
  ): Promise<PlaybackProgress | null> {
    const db = await open();
    return new Promise((resolve, reject) => {
      const request = db
        .transaction("checkpoints")
        .objectStore("checkpoints")
        .get(encodeProgressKey(key));
      request.onsuccess = () =>
        resolve(
          validPlaybackProgress(request.result, key) ? request.result : null,
        );
      request.onerror = () => reject(request.error);
    });
  }

  async function save(key: PlaybackProgressKey, checkpoint: PlaybackProgress) {
    if (
      !validPlaybackProgress(checkpoint, key) ||
      new TextEncoder().encode(JSON.stringify(checkpoint)).length >
        PLAYBACK_PROGRESS_MAX_BYTES
    ) {
      throw new Error("Invalid playback progress checkpoint");
    }
    const id = encodeProgressKey(key);
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("checkpoints", "readwrite");
      const records = tx.objectStore("checkpoints");
      const current = records.get(id);
      current.onsuccess = () => {
        if (
          !validPlaybackProgress(current.result, key) ||
          compareProgress(checkpoint, current.result) > 0
        ) {
          records.put(checkpoint, id);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () =>
        reject(tx.error ?? new Error("Could not save playback progress"));
    });
  }

  return { load, save };
}
