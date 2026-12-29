"use client";
import React, { forwardRef } from "react";
import { VideoPlayer as CompositionPlayer, type PlayerRef } from "@prompthon/promeo-renderer/player";
import type { VideoPlayerProps } from "./archive-player.js";
import { ScenePlayer, type SceneOptions } from "./scene-player.js";

/** Direct JSON playback follows the same Scene rules as archive playback. */
export const VideoPlayer = forwardRef<PlayerRef, VideoPlayerProps & SceneOptions>(
  function VideoPlayer(props, ref) {
    return props.document.schemaVersion >= 2 ? (
      <ScenePlayer {...props} ref={ref} />
    ) : (
      <CompositionPlayer {...props} ref={ref} />
    );
  },
);
