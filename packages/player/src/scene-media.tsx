"use client";
import React, { useLayoutEffect, useState } from "react";
import { projectData, resolveInteractionMarkers, type ScenePlacement } from "@prompthon/promeo-contracts";
import { SectionPlayback, type PlayerRef } from "@prompthon/promeo-renderer/player";
import type { VideoPlayerProps } from "./archive-player.js";
import type { SceneProgress } from "./scene-progress.js";
import type { DirectoryState } from "./scene-directory.js";
import { NavigationButtons, type PresentationDirection } from "./presentation-navigation.js";
import { Transport } from "./transport.js";

interface SceneBarProps {
  zh: boolean;
  directory: DirectoryState;
  index: number;
  count: number;
  busy?: boolean;
  previous: () => void;
  next?: () => void;
  children?: React.ReactNode;
}

/** Keep the controls outside the panels so swapping or resizing never moves them. */
export function SceneBar({
  zh,
  directory,
  index,
  count,
  busy,
  previous,
  next,
  children,
  video,
}: SceneBarProps & {
  video?: {
    transport: React.ReactNode;
    dwell: number;
    build: number;
    steps: number;
    step: (direction: PresentationDirection) => void;
  };
}) {
  return (
    <div className="pr-footer promeo-deck" data-dwell={video?.dwell} data-video={!!video}>
      <nav aria-label={zh ? "放映控制" : "Presentation controls"}>
        {video?.transport}
        <NavigationButtons
          compact
          showNextLabel={index + 1 < count}
          keyboardShortcuts
          disabled={busy}
          directory={directory}
          position={{ page: index, build: video?.build ?? 0, auto: false }}
          pageCount={count}
          stepCount={video?.steps}
          labels={
            zh
              ? {
                  pages: "直接翻页",
                  steps: "动画步进",
                  previousPage: "上一页",
                  nextPage: "下一页",
                  previousStep: "上一段动画",
                  nextStep: "下一段动画",
                  openPageDirectory: "显示目录",
                  closePageDirectory: "收起目录",
                }
              : { previousStep: "Previous animation", nextStep: "Next animation" }
          }
          canMove={(kind, direction) =>
            kind === "step" ? !!video : direction < 0 ? index > 0 : !!next
          }
          onMove={(kind, direction) => {
            if (kind === "step") video?.step(direction);
            else if (direction < 0) previous();
            else next?.();
          }}
        />
        <div className="promeo-tools">{children}</div>
      </nav>
    </div>
  );
}

export function SceneVideoBar({
  input,
  scene,
  progress,
  player,
  dwell,
  waiting,
  stopWait,
  onEnd,
  stepRef,
  step,
  startAnimation,
  onProgress,
  saveProgress,
  ...bar
}: SceneBarProps & {
  input: VideoPlayerProps;
  scene: ScenePlacement;
  progress: SceneProgress;
  player: PlayerRef | null;
  dwell: number;
  waiting: boolean;
  stepRef: React.RefObject<((direction: PresentationDirection) => boolean) | null>;
  step: (direction: PresentationDirection) => void;
  startAnimation: React.RefObject<boolean>;
  onProgress?: () => void;
  saveProgress(immediate?: boolean): void;
  stopWait: () => void;
  onEnd: () => void;
}) {
  const end = scene.data.durationInFrames - 1;
  const [frame, setFrame] = useState(progress.frame);
  const graph = input.document.graph;
  const { fps } = projectData(graph);
  const markers = React.useMemo(
    () =>
      resolveInteractionMarkers(graph)
        .stops.filter((s) => s.sceneId === scene.issue.id && s.localFrame < end)
        .map((s) => ({ ...s, frame: s.localFrame })),
    [graph, scene.issue.id, end],
  );
  useLayoutEffect(() => {
    // Restore only on entry. Opening or closing the directory must not seek.
    if (player && progress.frame) player.seekTo(Math.min(progress.frame, end));
  }, [player, progress, end]);
  useLayoutEffect(() => {
    if (!player) return;
    let reportedFrame = progress.frame;
    const remember = () => {
      progress.frame = player.getCurrentFrame();
      setFrame(progress.frame);
    };
    const tick = () => {
      remember();
      if (!player.isPlaying()) return;
      reportedFrame = progress.frame;
      saveProgress();
      if (progress.ended) return;
      const played = Math.min(99, Math.floor((100 * progress.frame) / Math.max(end, 1)));
      if (played > progress.played) {
        progress.played = played;
        onProgress?.();
      }
    };
    const checkpoint = () => { remember(); reportedFrame = progress.frame; saveProgress(true); };
    const seeked = () => { if (player.getCurrentFrame() !== reportedFrame) checkpoint(); };
    player.addEventListener("frameupdate", tick);
    player.addEventListener("seeked", seeked);
    player.addEventListener("pause", checkpoint);
    return () => {
      player.removeEventListener("frameupdate", tick);
      player.removeEventListener("seeked", seeked);
      player.removeEventListener("pause", checkpoint);
    };
  }, [player, progress, end, onProgress, saveProgress]);

  useLayoutEffect(() => {
    if (!player) return;
    // A final authored build need not be the end of the narration.
    const finalStop = {
      id: scene.issue.id,
      sceneId: scene.issue.id,
      kind: "pause" as const,
      frame: end,
      localFrame: end,
    };
    const steps = [...markers, finalStop];
    const normal = dwell === Infinity ? steps : [finalStop];
    const controller = new SectionPlayback(player, normal, end, (hold) => {
      if (hold?.frame === end) {
        progress.frame = end;
        progress.ended = true;
        onEnd();
      }
    });
    const resetSteps = () => controller.update(normal, end);
    // A step command plays just one build, even during timed playback.
    // On pause or seek the next ordinary Play uses the original setting.
    stepRef.current = (direction) => {
      const at = player.getCurrentFrame();
      if (direction < 0) {
        const previous = markers.filter((marker) => marker.frame < at).at(-1);
        if (!previous) return false;
        stopWait();
        player.pause();
        player.seekTo(previous.frame);
      } else if (at < end || !progress.ended) {
        stopWait();
        controller.update(steps, end);
        if (!player.isPlaying()) player.play();
      }
      return true;
    };
    player.addEventListener("play", stopWait);
    player.addEventListener("pause", resetSteps);
    player.addEventListener("seeked", resetSteps);
    player.addEventListener("seeked", stopWait);
    return () => {
      stepRef.current = null;
      controller.dispose();
      player.removeEventListener("play", stopWait);
      player.removeEventListener("pause", resetSteps);
      player.removeEventListener("seeked", resetSteps);
      player.removeEventListener("seeked", stopWait);
    };
  }, [player, end, scene.issue.id, markers, progress, dwell, onEnd, stopWait, stepRef]);
  useLayoutEffect(() => {
    if (!player || !startAnimation.current) return;
    startAnimation.current = false;
    stepRef.current?.(1);
  }, [player, startAnimation, stepRef]);

  return (
    <SceneBar
      {...bar}
      video={{
        dwell,
        build: markers.filter((m) => m.frame < frame).length,
        steps: markers.length + 1,
        step,
        transport: (
          <Transport
            player={bar.busy ? null : player}
            fps={fps}
            lastFrame={end}
            chinese={bar.zh}
            waiting={waiting}
            onSeek={(frame) => {
              stopWait();
              player?.seekTo(frame);
            }}
            onToggle={(e) => {
              if (waiting) stopWait();
              else player?.toggle(e);
            }}
          />
        ),
      }}
    />
  );
}
