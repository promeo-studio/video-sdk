"use client";
import React, { forwardRef, memo } from "react";
import { Player, Thumbnail, type PlayerRef } from "@remotion/player";
import { duration, projectData } from "@prompthon/video-contracts";
import { VideoComposition, type VideoCompositionProps } from "./composition.js";
import { missingRenderers } from "./registry.js";
export const VideoPlayer = memo(
  forwardRef<
    PlayerRef,
    VideoCompositionProps & {
      controls?: boolean;
      loop?: boolean;
      autoPlay?: boolean;
      style?: React.CSSProperties;
    }
  >(
    (
      {
        document,
        resolveAsset,
        registry,
        controls = true,
        loop = false,
        autoPlay = false,
        style,
      },
      ref,
    ) => {
      const p = projectData(document.graph),
        missing = missingRenderers(document, registry);
      if (missing.length)
        return <div role="alert">缺少渲染器：{missing.join(", ")}</div>;
      return (
        <Player
          ref={ref}
          component={VideoComposition}
          inputProps={{ document, resolveAsset, registry }}
          durationInFrames={duration(document.graph)}
          compositionWidth={p.width}
          compositionHeight={p.height}
          fps={p.fps}
          controls={controls}
          loop={loop}
          autoPlay={autoPlay}
          style={{ width: "100%", ...style }}
        />
      );
    },
  ),
);
export function VideoThumbnail({
  frame = 0,
  ...props
}: VideoCompositionProps & { frame?: number }) {
  const p = projectData(props.document.graph);
  return (
    <Thumbnail
      component={VideoComposition}
      inputProps={props}
      frameToDisplay={Math.min(frame, duration(props.document.graph) - 1)}
      durationInFrames={duration(props.document.graph)}
      compositionWidth={p.width}
      compositionHeight={p.height}
      fps={p.fps}
      style={{ width: "100%" }}
    />
  );
}
export type { PlayerRef };
