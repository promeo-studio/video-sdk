"use client";
import React, { forwardRef, useEffect, useRef } from "react";
import { VideoPlayer as CompositionPlayer, type PlayerRef } from "@prompthon/promeo-renderer/player";
import { VideoPlayer } from "./document-player.js";
import { missingRenderers } from "@prompthon/promeo-renderer";
import type { PlayableVideoArchive } from "@prompthon/promeo-renderer/archive";
import type { VideoArchiveSource } from "./session.js";
import { useVideoArchive } from "./use-video-archive.js";
import { PresentationPlayer } from "./presentation-player.js";
import { ScenePlayer, type SceneOptions } from "./scene-player.js";
import { SubtitlePlayer } from "./subtitle-player.js";

export type VideoPlayerProps = React.ComponentPropsWithoutRef<typeof CompositionPlayer>;
export interface VideoArchivePlayerProps
  extends Omit<VideoPlayerProps, "document" | "resolveAsset">, SceneOptions {
  source: VideoArchiveSource | null;
  /** Host-owned key for a protected project. */
  archiveKey?: CryptoKey;
  /** Include SRT import, track selection and Save a copy below the picture. */
  subtitleControls?: boolean;
  /** Include the standard page directory, build navigation and page hold control. */
  presentationControls?: boolean;
  fallback?: React.ReactNode;
  renderError?: (error: Error) => React.ReactNode;
  renderMissingRenderers?: (versions: string[]) => React.ReactNode;
  /** The component owns this playback; do not dispose it yourself. */
  onReady?: (playback: PlayableVideoArchive) => void;
  onError?: (error: Error) => void;
}

/** Embed a .promeo or legacy Studio archive. */
export const VideoArchivePlayer = forwardRef<PlayerRef, VideoArchivePlayerProps>(
  function VideoArchivePlayer(
    { source, archiveKey, sceneHost, renderBlock, onComplete, subtitleControls, presentationControls, fallback, renderError, renderMissingRenderers, onReady, onError,
      ...playerProps },
    ref,
  ) {
    const archive = useVideoArchive();
    const { open, close, loaded, error, status } = archive;
    const callbacks = useRef({ onReady, onError });
    useEffect(() => { callbacks.current = { onReady, onError }; }, [onReady, onError]);
    useEffect(() => {
      if (source) void open(source, archiveKey);
      else close();
    }, [source, archiveKey, open, close]);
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
    const scenes = loaded.playback.document.schemaVersion >= 2;
    if (subtitleControls)
      return <SubtitlePlayer presentationControls={scenes || presentationControls} key={loaded.key} ref={ref}
        playback={loaded.playback} archiveKey={archiveKey} sceneHost={sceneHost} renderBlock={renderBlock}
        onComplete={onComplete} {...playerProps} />;
    if (scenes)
      return <ScenePlayer key={loaded.key} {...playerProps} ref={ref} sceneHost={sceneHost}
        renderBlock={renderBlock} onComplete={onComplete}
        document={loaded.playback.document} resolveAsset={loaded.playback.resolveAsset}/>;
    const Player = presentationControls ? PresentationPlayer : VideoPlayer;
    return <Player {...playerProps} key={loaded.key} ref={ref}
      document={loaded.playback.document} resolveAsset={loaded.playback.resolveAsset} />;
  },
);
