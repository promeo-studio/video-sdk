"use client";
import { useLayoutEffect, useMemo, useRef } from "react";
import {
  projectData,
  scenes,
  type VideoDocument,
} from "@prompthon/promeo-contracts";
import type { PlayerRef } from "@prompthon/promeo-renderer/player";
import { resumeFrame, type PlaybackProgressOptions } from "./progress.js";
import {
  playbackRevision,
  usePlaybackProgress,
} from "./use-playback-progress.js";

/** The original presentation clock uses absolute frames. Translate to stable Scene-local frames on save. */
export function useCompositionProgress(
  document: VideoDocument,
  player: PlayerRef | null,
  options: PlaybackProgressOptions,
) {
  const { projectId, graph } = document;
  const { fps } = projectData(graph);
  const ordered = useMemo(() => scenes(graph), [graph]);
  const revision = playbackRevision(document);
  const clock = useMemo(
    () => ({ frame: 0, completed: false }),
    [projectId, revision, options.progressScope],
  );
  const checkpoint = usePlaybackProgress(projectId, revision, options, () => {
    let page = ordered.at(0);
    for (const candidate of ordered) {
      if (candidate.startFrame > clock.frame) break;
      page = candidate;
    }
    if (!page) return null;
    const path = [projectId, page.issue.id];
    return {
      cursor: path,
      completed: clock.completed,
      pages: [
        {
          path,
          frame: clock.frame - page.startFrame,
          fps,
          mediaRevision: String(page.issue.revision),
        },
      ],
    };
  });
  const applied = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const saved = checkpoint.restored;
    if (!player || !saved || applied.current === saved.checkpointId) return;
    const scene = ordered.find((page) => page.issue.id === saved.cursor[1]);
    const page = saved.pages.find(
      (page) => page.path.length === 2 && page.path[1] === scene?.issue.id,
    );
    if (!scene || !page) return;
    applied.current = saved.checkpointId;
    clock.frame =
      scene.startFrame + resumeFrame(page, fps, scene.data.durationInFrames);
    clock.completed = saved.revision === revision && saved.completed === true;
    player.seekTo(clock.frame);
  }, [player, checkpoint.restored, fps, ordered, clock, revision]);

  useLayoutEffect(() => {
    if (!player) return;
    const save = (immediate: boolean) => {
      const frame = player.getCurrentFrame();
      if (frame === clock.frame && !immediate) return;
      clock.frame = frame;
      checkpoint.changed(immediate);
    };
    const tick = () => {
      if (player.isPlaying()) save(false);
    };
    const seek = () => {
      if (player.getCurrentFrame() !== clock.frame) save(true);
    };
    const pause = () => save(true);
    const play = () => {
      checkpoint.touch();
    };
    const ended = () => {
      clock.completed = true;
      save(true);
    };
    player.addEventListener("frameupdate", tick);
    player.addEventListener("seeked", seek);
    player.addEventListener("play", play);
    player.addEventListener("pause", pause);
    player.addEventListener("ended", ended);
    return () => {
      player.removeEventListener("frameupdate", tick);
      player.removeEventListener("seeked", seek);
      player.removeEventListener("play", play);
      player.removeEventListener("pause", pause);
      player.removeEventListener("ended", ended);
    };
  }, [player, clock, checkpoint.changed, checkpoint.touch]);
  return checkpoint;
}
