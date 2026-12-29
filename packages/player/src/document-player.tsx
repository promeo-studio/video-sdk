"use client";
import React, { forwardRef, useCallback, useState } from "react";
import { VideoPlayer as CompositionPlayer, type PlayerRef } from "@prompthon/promeo-renderer/player";
import type { VideoPlayerProps } from "./archive-player.js";
import { ScenePlayer, type SceneOptions } from "./scene-player.js";
import { useCompositionProgress } from "./composition-progress.js";
import type { PlaybackProgressOptions } from "./progress.js";

/** Direct JSON playback follows the same Scene rules as archive playback. */
export const VideoPlayer = forwardRef<PlayerRef, VideoPlayerProps & SceneOptions>(
  function VideoPlayer(props, ref) {
    return props.document.schemaVersion >= 2 ? (
      <ScenePlayer {...props} ref={ref} />
    ) : (
      <SavedComposition {...props} ref={ref} />
    );
  },
);

const SavedComposition = forwardRef<PlayerRef, VideoPlayerProps & SceneOptions>(function SavedComposition(
  {progressStore, progressScope, progressSync, onProgressError, sceneHost, renderBlock, onComplete, tools, ...props}, ref,
) {
  const [player, setPlayer] = useState<PlayerRef | null>(null);
  const options: PlaybackProgressOptions = {
    progressStore: props.activeSceneId ? false : progressStore, progressScope, progressSync, onProgressError,
  };
  useCompositionProgress(props.document, player, options);
  const attach = useCallback((value: PlayerRef | null) => {
    setPlayer(value);
    if (typeof ref === "function") return ref(value);
    if (ref) ref.current = value;
  }, [ref]);
  return <CompositionPlayer {...props} ref={attach} />;
});
