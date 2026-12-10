"use client";
import React, { forwardRef, useEffect, useRef } from "react";
import { VideoPlayer, type PlayerRef } from "@prompthon/promeo-renderer/player";
import { missingRenderers } from "@prompthon/promeo-renderer";
import type { PlayableVideoArchive } from "@prompthon/promeo-renderer/archive";
import type { VideoArchiveSource } from "./session.js";
import { useVideoArchive } from "./use-video-archive.js";

export type VideoPlayerProps = React.ComponentPropsWithoutRef<typeof VideoPlayer>;
export interface VideoArchivePlayerProps
  extends Omit<VideoPlayerProps, "document" | "resolveAsset"> {
  source: VideoArchiveSource | null;
  fallback?: React.ReactNode;
  renderError?: (error: Error) => React.ReactNode;
  renderMissingRenderers?: (versions: string[]) => React.ReactNode;
  /** The component owns this playback; do not dispose it yourself. */
  onReady?: (playback: PlayableVideoArchive) => void;
  onError?: (error: Error) => void;
}

/** Embed a complete .prompthon.zip without Studio, a local service or sign-in. */
export const VideoArchivePlayer = forwardRef<PlayerRef, VideoArchivePlayerProps>(
  function VideoArchivePlayer(
    { source, fallback, renderError, renderMissingRenderers, onReady, onError,
      ...playerProps },
    ref,
  ) {
    const archive = useVideoArchive();
    const { open, close, loaded, error, status } = archive;
    const callbacks = useRef({ onReady, onError });
    useEffect(() => { callbacks.current = { onReady, onError }; }, [onReady, onError]);
    useEffect(() => {
      if (source) void open(source);
      else close();
    }, [source, open, close]);
    useEffect(() => {
      if (archive.source !== source) return;
      if (status === "ready" && loaded) callbacks.current.onReady?.(loaded.playback);
      if (status === "error" && error) callbacks.current.onError?.(error);
    }, [archive.source, source, status, loaded, error]);

    if (archive.source === source && error)
      return renderError ? renderError(error) : <div role="alert">{error.message}</div>;
    if (!loaded || loaded.source !== source)
      return fallback ?? (source ? <div role="status">Opening video package…</div> : null);
    const missing = missingRenderers(loaded.playback.document, playerProps.registry);
    if (missing.length)
      return renderMissingRenderers
        ? renderMissingRenderers(missing)
        : <div role="alert">Required renderers are not installed: {missing.join(", ")}</div>;
    return <VideoPlayer {...playerProps} key={loaded.key} ref={ref}
      document={loaded.playback.document} resolveAsset={loaded.playback.resolveAsset} />;
  },
);
