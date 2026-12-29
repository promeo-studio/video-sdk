import { DatabaseSync } from "node:sqlite";
import {
  compareProgress,
  encodeProgressKey,
  PLAYBACK_PROGRESS_MAX_BYTES,
  validPlaybackProgress,
  type PlaybackProgress,
  type PlaybackProgressKey,
  type PlaybackProgressStore,
} from "./progress.js";

/** Open in the desktop host. Keep filesystem paths and SQLite access outside the renderer. */
export function createSQLitePlaybackProgressStore(
  filename: string,
): PlaybackProgressStore & { close(): void } {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA busy_timeout = 1500;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS playback_checkpoints (
      storage_key TEXT PRIMARY KEY NOT NULL,
      checkpoint TEXT NOT NULL
    );
  `);
  const read = db.prepare(
    "SELECT checkpoint FROM playback_checkpoints WHERE storage_key = ?",
  );
  const write = db.prepare(
    "INSERT OR REPLACE INTO playback_checkpoints VALUES (?, ?)",
  );
  function decode(key: PlaybackProgressKey): PlaybackProgress | null {
    const result = read.get(encodeProgressKey(key));
    try {
      const checkpoint = JSON.parse(String(result?.checkpoint ?? "null"));
      return validPlaybackProgress(checkpoint, key) ? checkpoint : null;
    } catch {
      return null;
    }
  }
  return {
    async load(key) {
      return decode(key);
    },
    async save(key, checkpoint) {
      if (!validPlaybackProgress(checkpoint, key))
        throw new Error("Invalid playback progress checkpoint");
      const json = JSON.stringify(checkpoint);
      if (Buffer.byteLength(json) > PLAYBACK_PROGRESS_MAX_BYTES)
        throw new Error("Playback checkpoint is too large");
      const id = encodeProgressKey(key);
      db.exec("BEGIN IMMEDIATE");
      try {
        const previous = decode(key);
        if (!previous || compareProgress(checkpoint, previous) > 0)
          write.run(id, json);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close() {
      db.close();
    },
  };
}
