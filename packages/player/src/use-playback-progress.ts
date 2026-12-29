"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { VideoDocument } from "@prompthon/promeo-contracts";
import { projectData } from "@prompthon/promeo-contracts";
import { createIndexedDBPlaybackProgressStore } from "./progress-indexeddb.js";
import {
  createPlaybackProgressSession,
  type ProgressSnapshot,
} from "./progress-session.js";
import type { PlaybackProgress, PlaybackProgressOptions } from "./progress.js";

const browserProgress = createIndexedDBPlaybackProgressStore();

/** The desktop host dispatches this event during a normal close to drain local writes. */
export const PLAYBACK_PROGRESS_FLUSH_EVENT = "promeo:flush-playback-progress";

export function playbackRevision(document: VideoDocument) {
  const edits = projectData(document.graph).playerEdits?.version ?? 0;
  return JSON.stringify([
    document.captureRelease?.id ?? null,
    document.graph.revision,
    edits,
    document.schemaVersion,
  ]);
}

export function usePlaybackProgress(
  projectId: string,
  revision: string,
  options: PlaybackProgressOptions,
  snapshot: () => ProgressSnapshot | null,
) {
  const onError = useRef(options.onProgressError);
  onError.current = options.onProgressError;
  const store = options.progressStore ?? browserProgress;
  const identity = useMemo(
    () => ({ snapshot }),
    [projectId, revision, store, options.progressScope, options.progressSync],
  );
  identity.snapshot = snapshot;
  const active = useRef<
    ReturnType<typeof createPlaybackProgressSession> | undefined
  >(undefined);
  const restored = useRef<{ identity: object; checkpoint: PlaybackProgress }>(
    undefined,
  );
  const [, render] = useState(0);
  useEffect(() => {
    if (
      !store ||
      (store === browserProgress && typeof indexedDB === "undefined")
    )
      return;
    let live = true;
    const session = createPlaybackProgressSession(
      { projectId, scope: options.progressScope },
      revision,
      store,
      {
        progressSync: options.progressSync,
        onProgressError: (error, source) => onError.current?.(error, source),
      },
      () => identity.snapshot(),
      (checkpoint) => {
        if (live) {
          restored.current = { identity, checkpoint };
          render((count) => count + 1);
        }
      },
    );
    active.current = session;
    void session.start();
    const flush = () => {
      void session.flush();
    };
    const hide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const awaitFlush = (event: Event) => {
      const add = (event as CustomEvent<(work: Promise<void>) => void>).detail;
      if (typeof add === "function") add(session.flush());
    };
    window.addEventListener("pagehide", flush);
    const online = () => {
      void session.online();
    };
    window.addEventListener("online", online);
    window.addEventListener(PLAYBACK_PROGRESS_FLUSH_EVENT, awaitFlush);
    document.addEventListener("visibilitychange", hide);
    return () => {
      live = false;
      if (active.current === session) active.current = undefined;
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("online", online);
      window.removeEventListener(PLAYBACK_PROGRESS_FLUSH_EVENT, awaitFlush);
      document.removeEventListener("visibilitychange", hide);
      session.close();
    };
  }, [
    projectId,
    revision,
    store,
    options.progressScope,
    options.progressSync,
    identity,
  ]);
  const touch = useCallback(() => active.current?.touch(), []);
  const changed = useCallback(
    (immediate?: boolean) => active.current?.changed(immediate),
    [],
  );
  return {
    touch,
    changed,
    restored:
      restored.current?.identity === identity
        ? restored.current.checkpoint
        : undefined,
  };
}
