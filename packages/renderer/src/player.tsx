"use client";
import React, { forwardRef, memo, useCallback, useMemo, useState } from "react";
import { Player, Thumbnail, type PlayerRef } from "@remotion/player";
import { duration, projectData, resolveInteractionMarkers } from "@prompthon/promeo-contracts";
import { SectionControls } from "./section-controls.js";
import { VideoComposition, type VideoCompositionProps } from "./composition.js";
import { missingRenderers } from "./registry.js";
export const VideoPlayer = memo(
  forwardRef<
    PlayerRef,
    VideoCompositionProps & {
      controls?: boolean;
      loop?: boolean;
      autoPlay?: boolean;
      interactiveStops?: boolean;
      sectionLabels?: { previous: string; next: string };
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
        interactiveStops = false,
        sectionLabels,
        style,
      },
      ref,
    ) => {
      const [player, setPlayer] = useState<PlayerRef | null>(null);
      const attach = useCallback((value: PlayerRef | null) => {
        setPlayer(value);
        if (typeof ref === "function") return ref(value);
        if (ref) ref.current = value;
      }, [ref]);
      const stops = useMemo(() => interactiveStops ? resolveInteractionMarkers(document.graph).stops : [],
        [interactiveStops, document.graph]);
      const total = duration(document.graph);
      const p = projectData(document.graph),
        missing = missingRenderers(document, registry);
      if (missing.length)
        return <div role="alert">缺少渲染器：{missing.join(", ")}</div>;
      return (
        <><Player
          ref={interactiveStops ? attach : ref}
          component={VideoComposition}
          inputProps={{ document, resolveAsset, registry }}
          durationInFrames={total}
          compositionWidth={p.width}
          compositionHeight={p.height}
          fps={p.fps}
          controls={controls}
          loop={loop}
          autoPlay={autoPlay}
          style={{ width: "100%", ...style }}
        />
          {interactiveStops && player && stops.length > 0 && <SectionControls key={document.projectId}
            player={player} stops={stops} lastFrame={total - 1} controls={controls} labels={sectionLabels} />}
        </>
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
