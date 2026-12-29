import {
  compareProgress,
  validPlaybackProgress,
  type PlaybackProgress,
  type PlaybackProgressKey,
  type PlaybackProgressOptions,
  type PlaybackProgressStore,
} from "./progress.js";

export type ProgressSnapshot = Pick<
  PlaybackProgress,
  "cursor" | "pages" | "completed"
>;

export function createPlaybackProgressSession(
  key: PlaybackProgressKey,
  revision: string,
  store: PlaybackProgressStore,
  options: Pick<PlaybackProgressOptions, "progressSync" | "onProgressError">,
  snapshot: () => ProgressSnapshot | null,
  restore: (progress: PlaybackProgress) => void,
) {
  let touched = false;
  let dirty = false;
  let disposed = false;
  let local: PlaybackProgress | null = null;
  let pending: PlaybackProgress | null = null;
  let writing: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let remoteTimer: ReturnType<typeof setTimeout> | undefined;
  let sending = false;
  let pulling = false;
  let synced: string | undefined;
  let lastPayload = "";
  let clock = 0;
  let remoteFailures = 0;
  const stop = new AbortController();
  const report = (error: unknown, source: "storage" | "sync") => {
    try {
      options.onProgressError?.(error, source);
    } catch {
      /* errors are advisory */
    }
  };

  async function push() {
    const sync = options.progressSync;
    if (!sync || disposed || !local || local.checkpointId === synced || sending)
      return;
    sending = true;
    const checkpoint = local;
    try {
      await sync.push(
        key,
        checkpoint,
        AbortSignal.any([stop.signal, AbortSignal.timeout(12000)]),
      );
      synced = checkpoint.checkpointId;
      remoteFailures = 0;
    } catch (error) {
      if (disposed) return;
      report(error, "sync");
      remoteFailures++;
      if (!remoteTimer) {
        remoteTimer = setTimeout(
          () => {
            remoteTimer = undefined;
            void push();
          },
          Math.min(30000, 1000 * 2 ** Math.min(remoteFailures, 5)),
        );
      }
    } finally {
      sending = false;
    }
    if (!remoteTimer && local?.checkpointId !== synced) void push();
  }

  async function start() {
    try {
      const saved = await store.load(key);
      if (disposed) return;
      if (
        validPlaybackProgress(saved, key) &&
        (!local || compareProgress(saved, local) > 0)
      ) {
        local = saved;
        clock = Math.max(clock, saved.updatedAt);
        if (!touched) restore(saved);
      }
    } catch (error) {
      if (!disposed) report(error, "storage");
    }
    await syncWhenAvailable();
  }

  async function syncWhenAvailable() {
    const sync = options.progressSync;
    if (disposed || !sync) return;
    if (sync.pull && !touched && !pulling) {
      pulling = true;
      try {
        const remote = await sync.pull(
          key,
          AbortSignal.any([stop.signal, AbortSignal.timeout(12000)]),
        );
        if (disposed) return;
        if (
          !touched &&
          validPlaybackProgress(remote, key) &&
          (!local || compareProgress(remote, local) > 0)
        ) {
          clock = Math.max(clock, remote.updatedAt);
          await store.save(key, remote);
          if (!disposed && !touched) {
            local = remote;
            synced = remote.checkpointId;
            restore(remote);
          }
        }
      } catch (error) {
        if (!disposed) report(error, "sync");
      } finally {
        pulling = false;
      }
    }
    if (!disposed) void push();
  }

  function drain(): Promise<void> {
    if (writing) return writing;
    if (!pending) return Promise.resolve();
    writing = (async () => {
      while (pending) {
        const value = pending;
        pending = null;
        try {
          await store.save(key, value);
          if (!local || compareProgress(value, local) >= 0) local = value;
          if (!disposed && !remoteTimer) void push();
        } catch (error) {
          if (!pending) {
            lastPayload = "";
            dirty = true;
          }
          if (!disposed) report(error, "storage");
        }
      }
    })().finally(() => {
      writing = undefined;
      if (pending) return drain();
    });
    return writing;
  }

  function flush(): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    if (!dirty) return drain();
    dirty = false;
    try {
      const now = snapshot();
      const payload = JSON.stringify(now);
      if (now && payload !== lastPayload) {
        pending = {
          ...now,
          schemaVersion: 1,
          revision,
          checkpointId: crypto.randomUUID(),
          updatedAt: (clock = Math.max(Date.now(), clock + 1)),
        };
        lastPayload = payload;
      }
    } catch (error) {
      report(error, "storage");
    }
    return drain();
  }

  return {
    start,
    touch() {
      touched = true;
    },
    changed(immediate = false) {
      if (disposed) return;
      touched = dirty = true;
      if (immediate)
        queueMicrotask(() => {
          if (!disposed) void flush();
        });
      else
        timer ??= setTimeout(() => {
          void flush();
        }, 1500);
    },
    flush,
    online() {
      clearTimeout(remoteTimer);
      remoteTimer = undefined;
      return syncWhenAvailable();
    },
    close() {
      disposed = true;
      stop.abort();
      clearTimeout(remoteTimer);
      void flush();
    },
  };
}
