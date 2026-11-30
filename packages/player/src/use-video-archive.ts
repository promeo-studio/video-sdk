"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { VideoArchiveSession, type VideoArchiveState } from "./session.js";

export interface UseVideoArchiveResult extends VideoArchiveState {
  open: VideoArchiveSession["open"];
  close: VideoArchiveSession["close"];
}

/** Headless React integration; package media are released on unmount. */
export function useVideoArchive(): UseVideoArchiveResult {
  const [session] = useState(() => new VideoArchiveSession());
  const state = useSyncExternalStore(
    session.subscribe, session.getSnapshot, session.getSnapshot,
  );
  useEffect(() => () => session.close(), [session]);
  return { ...state, open: session.open, close: session.close };
}
