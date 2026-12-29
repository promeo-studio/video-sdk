"use client";
import React, { forwardRef, memo, useCallback, useMemo, useState } from "react";
import { Player, Thumbnail, type PlayerRef } from "@remotion/player";
import { Sequence } from "remotion";
import { duration, projectData, scenes, resolveInteractionMarkers } from "@prompthon/promeo-contracts";
import { SectionControls } from "./section-controls.js";
import { VideoComposition, type VideoCompositionProps } from "./composition.js";
import { missingRenderers } from "./registry.js";
function SceneWindow({offset, ...props}: VideoCompositionProps & {offset?: number}) {
  if (!offset) return <VideoComposition {...props} />;
  return <Sequence from={-offset}><VideoComposition {...props} /></Sequence>;
}
export const VideoPlayer = memo(
  forwardRef<
    PlayerRef,
    VideoCompositionProps & {
      controls?: boolean;
      clickToPlay?: boolean;
      allowFullscreen?: boolean;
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
        activeSceneId,
        resolveAsset,
        registry,
        subtitleMode,
        controls = true,
        clickToPlay,
        allowFullscreen = true,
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
      const active = useMemo(() => activeSceneId ? scenes(document.graph).find(s => s.issue.id === activeSceneId) : undefined,
        [document.graph, activeSceneId]);
      // Remotion restarts its playback clock when inputProps changes identity.
      // Progress and layout updates must not discard fractional frame time.
      const inputProps = useMemo(
        () => ({ document, resolveAsset, registry, subtitleMode, activeSceneId, offset: active?.startFrame }),
        [document, resolveAsset, registry, subtitleMode, activeSceneId, active?.startFrame],
      );
      const stops = useMemo(() => interactiveStops ? resolveInteractionMarkers(document.graph).stops
        .filter(s => !active || s.sceneId === activeSceneId)
        .map(s => active ? {...s, frame: s.localFrame} : s) : [],
        [interactiveStops, document.graph, active, activeSceneId]);
      if (activeSceneId && !active?.hasVideo) return null;
      const total = active ? active.data.durationInFrames : duration(document.graph);
      const p = projectData(document.graph),
        missing = missingRenderers(document, registry);
      if (missing.length)
        return <div role="alert">缺少渲染器：{missing.join(", ")}</div>;
      return (
        <><Player
          ref={interactiveStops ? attach : ref}
          component={SceneWindow}
          inputProps={inputProps}
          durationInFrames={total}
          compositionWidth={p.width}
          compositionHeight={p.height}
          fps={p.fps}
          controls={controls}
          clickToPlay={clickToPlay}
          allowFullscreen={allowFullscreen}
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
export { SectionPlayback } from "./section-playback.js";
