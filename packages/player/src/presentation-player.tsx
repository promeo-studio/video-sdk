"use client";
import React, { forwardRef, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { projectData } from "@prompthon/promeo-contracts";
import { SectionPlayback, VideoPlayer, type PlayerRef } from "@prompthon/promeo-renderer/player";
import type { VideoPlayerProps } from "./archive-player.js";
import { navigatePresentation, PresentationNavigation, PresentationSurface,
  type PresentationDirection, type PresentationMoveKind } from "./presentation-navigation.js";
import { playbackStops, positionAt, presentationTarget, presentationTimeline } from "./presentation-timeline.js";

import { controlsStyle } from "./controls-style.js";
import { PlayerIcon } from "./player-icons.js";
import { ScenePlayer, type SceneOptions } from "./scene-player.js";
import type { PlaybackProgressOptions } from "./progress.js";
import { useCompositionProgress } from "./composition-progress.js";
import { Transport } from "./transport.js";
import { PageDwell } from "./page-dwell.js";
import { AgentHost, EditorContext, MarkerTools } from "./marker-tools.js";
import { registerPlayerTools } from "./webmcp.js";

const zh = {
  pages: "直接翻页", steps: "动画步进", previousPage: "上一页", nextPage: "下一页",
  previousStep: "上一步", nextStep: "下一步", pageDirectory: "演讲目录",
  openPageDirectory: "显示目录", closePageDirectory: "关闭目录",
};

/** One composition, one clock. Presentation controls never slice or re-time media. */
const VideoPresentation = forwardRef<PlayerRef, VideoPlayerProps & PlaybackProgressOptions & { tools?: React.ReactNode }>(function PresentationPlayer(
  { document: project, interactiveStops, controls = true, allowFullscreen = true, tools,
    progressStore, progressScope, progressSync, onProgressError, ...props }, ref,
) {
  const timeline = useMemo(() => presentationTimeline(project.graph), [project.graph]);
  const { width, height, locale, fps } = projectData(project.graph);
  const chinese = /^zh/i.test(locale);
  const [dwell, setDwell] = useState(() => (interactiveStops ?? timeline.hasMarkers) ? Infinity : 0);
  const [waitingAt, setWaitingAt] = useState<number | null>(null);
  const waiting = waitingAt !== null;
  const [player, setPlayer] = useState<PlayerRef | null>(null);
  useCompositionProgress(project, player, { progressStore, progressScope, progressSync, onProgressError });
  const [position, setPosition] = useState(() => ({ ...positionAt(timeline, 0), settled: false }));
  const [history, setHistory] = useState(() => ({ timeline, percentages: timeline.pages.map(() => 0) }));
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  const shell = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [error, setError] = useState("");
  const firstOpen = useRef(true);
  const scheduled = useRef(0);
  const editor = React.useContext(EditorContext);
  const agent = React.useContext(AgentHost);
  const connect = agent ? agent.connect : undefined;
  const seek = editor?.snapshot().seek;
  const attach = useCallback((value: PlayerRef | null) => {
    setPlayer(value);
    if (typeof ref === "function") return ref(value);
    if (ref) ref.current = value;
  }, [ref]);

  useLayoutEffect(() => {
    if (!player) return;
    // A deck can start with an empty animation frame. Show the completed cover
    // on first open only, never on subtitle changes, re-renders or scrubbing.
    if (firstOpen.current && dwell === Infinity && !props.autoPlay && player.getCurrentFrame() === 0) {
      const cover = timeline.pages[0];
      const frame = timeline.isDeck ? cover?.frames[0] : cover?.previewFrame;
      if (frame) player.seekTo(frame);
    }
    firstOpen.current = false;
    const sync = () => {
      const frame = player.getCurrentFrame();
      const next = positionAt(timeline, frame);
      // Legacy decks keep free navigation. Track only the local progress of
      // visited pages, so jumping to page ten leaves skipped pages at zero.
      const page = timeline.pages[next.page];
      if (page) {
        const end = page.frames.at(-1) ?? ((timeline.pages[next.page + 1]?.startFrame ?? timeline.lastFrame + 1) - 1);
        const value = frame >= end ? 100 : Math.floor(100 * Math.max(0, frame - page.startFrame) / (end - page.startFrame));
        setHistory(prev => {
          if (prev.timeline === timeline && prev.percentages[next.page]! >= value) return prev;
          const percentages = prev.timeline === timeline ? [...prev.percentages] : timeline.pages.map(() => 0);
          percentages[next.page] = value;
          return { timeline, percentages };
        });
      }
      const settled = timeline.atStop.has(frame) && !player.isPlaying();
      setPosition(prev => prev.page === next.page && prev.build === next.build && prev.settled === settled
        ? prev : { ...next, settled });
    };
    const stops = playbackStops(timeline, dwell);
    const cancelWait = () => setWaitingAt(null);
    const sections = stops.length ? new SectionPlayback(player, stops, timeline.lastFrame, hold => {
      // Only a playback crossing starts the timer. Seeking onto a stop stays paused.
      setWaitingAt(hold && dwell !== Infinity && hold.frame < timeline.lastFrame ? hold.frame : null);
      sync();
    }) : null;
    sync();
    player.addEventListener("play", cancelWait);
    player.addEventListener("seeked", cancelWait);
    player.addEventListener("play", sync);
    player.addEventListener("pause", sync);
    player.addEventListener("frameupdate", sync);
    player.addEventListener("seeked", sync);
    return () => {
      sections?.dispose();
      player.removeEventListener("play", cancelWait);
      player.removeEventListener("seeked", cancelWait);
      player.removeEventListener("play", sync);
      player.removeEventListener("pause", sync);
      player.removeEventListener("frameupdate", sync);
      player.removeEventListener("seeked", sync);
    };
  }, [player, timeline, dwell, props.autoPlay]);

  useLayoutEffect(() => {
    if (!player || !editor) return;
    const detach = editor.attach({
      frame: () => player.getCurrentFrame(),
      pause: () => {
        cancelAnimationFrame(scheduled.current);
        setWaitingAt(null);
        player.pause();
      },
    });
    const unregister = registerPlayerTools(editor, connect);
    return () => { unregister(); detach(); };
  }, [player, editor, connect]);

  // Wait for the new composition length before seeking into a newly added page.
  useLayoutEffect(() => {
    if (player && seek) player.seekTo(seek.frame);
  }, [player, seek]);

  useLayoutEffect(() => {
    if (!player || waitingAt === null || !Number.isFinite(dwell) || !dwell) return;
    const timer = setTimeout(() => {
      setWaitingAt(null);
      if (player.isPlaying() || player.getCurrentFrame() !== waitingAt || waitingAt >= timeline.lastFrame) return;
      if (timeline.stills) {
        const page = positionAt(timeline, waitingAt).page + 1;
        const next = timeline.pages[page];
        if (!next) return;
        player.seekTo(next.startFrame);
        if (page < timeline.pages.length - 1) setWaitingAt(next.startFrame);
      } else player.play();
    }, dwell * 1000);
    return () => clearTimeout(timer);
  }, [player, waitingAt, dwell, timeline]);

  useEffect(() => () => cancelAnimationFrame(scheduled.current), [player]);
  const resume = () => {
    // Wait for the seek to commit before resuming. Remotion
    // otherwise restarts at zero on jumps away from the final frame.
    scheduled.current = requestAnimationFrame(() => player?.play());
  };
  const jump = (page: number, build = 0, still = false) => {
    if (!player) return;
    setError("");
    cancelAnimationFrame(scheduled.current);
    const running = player.isPlaying() || waiting;
    const target = presentationTarget(timeline, page, build, still || (dwell !== Infinity && !running));
    setWaitingAt(null);
    player.pause();
    player.seekTo(target.frame);
    if (timeline.stills && dwell > 0) {
      if (running && dwell !== Infinity && page < timeline.pages.length - 1) setWaitingAt(target.frame);
      return;
    }
    if (dwell === Infinity ? target.animate : running && target.frame < timeline.lastFrame) resume();
  };
  const move = (kind: PresentationMoveKind, direction: PresentationDirection) => {
    if (!player) return;
    const frame = player.getCurrentFrame();
    const current = positionAt(timeline, frame);
    const next = navigatePresentation(current, timeline.counts, kind, direction);
    if (kind === "step" && direction === 1 && next?.page !== current.page &&
        frame < (timeline.pages[current.page]?.frames.at(-1) ?? frame)) {
      setError(chinese ? "请先播放完本页最后一段动画。" : "Finish the last animation on this page first.");
    } else if (next) {
      jump(next.page, next.build, next.still);
    } else if (kind === "step") {
      setError(direction < 0
        ? (chinese ? "已到开头，没有上一段动画或上一页。" : "There is no previous animation or page.")
        : (chinese ? "已到结尾，没有下一段动画或下一页。" : "There is no next animation or page."));
    }
  };
  const changeDwell = (seconds: number) => {
    if (seconds === dwell) return;
    setDwell(seconds);
    setWaitingAt(null);
    if (player && timeline.stills && seconds > 0) {
      cancelAnimationFrame(scheduled.current);
      const { page } = positionAt(timeline, player.getCurrentFrame());
      const frame = timeline.pages[page]!.startFrame;
      const running = player.isPlaying() || waiting || dwell === Infinity;
      player.pause();
      player.seekTo(frame);
      if (running && Number.isFinite(seconds) && page < timeline.pages.length - 1) setWaitingAt(frame);
      return;
    }
    if (!player || seconds === Infinity || player.isPlaying()) return;
    const frame = player.getCurrentFrame();
    // Changing an active hold takes effect here. Preserve an explicit user pause.
    if (frame === timeline.lastFrame || !(waiting || (dwell === Infinity && timeline.holds.some(s => s.frame === frame)))) return;
    if (seconds > 0 && timeline.pageHolds.some(s => s.frame === frame)) setWaitingAt(frame);
    else resume();
  };
  const toggle = (event?: React.SyntheticEvent) => {
    cancelAnimationFrame(scheduled.current);
    if (waiting) setWaitingAt(null);
    else if (player && timeline.stills && dwell > 0 && !player.isPlaying()) {
      const next = (position.page + 1) % timeline.pages.length;
      if (dwell === Infinity) jump(next);
      else {
        if (next === 0) player.seekTo(0);
        setWaitingAt(next === 0 ? 0 : player.getCurrentFrame());
      }
    }
    else player?.toggle(event);
  };

  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === shell.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const fullscreen = async () => {
    setError("");
    try {
      if (full) await document.exitFullscreen();
      else await shell.current!.requestFullscreen();
    } catch {
      setError(chinese ? "当前浏览器无法使用全屏。" : "Full screen is unavailable in this browser.");
    }
  };

  const visible = controls && timeline.pages.length > 0;
  useEffect(() => {
    if (!visible) return;
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || e.isComposing) return;
      if (player && editor && e.key.toLowerCase() === "m" && !(e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.closest("input:not([type=range]),textarea,select,[role=textbox]")))) {
        e.preventDefault();
        e.stopImmediatePropagation();
        try { editor.mark(); } catch (cause) { setError((cause as Error).message); }
        return;
      }
      if (e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.closest("input,textarea,select,[role=textbox],[role=slider],[role=dialog]"))) return;
      if (player && timeline.movie && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        const offset = Math.round(fps * 5) * (e.key === "ArrowLeft" ? -1 : 1);
        player.seekTo(Math.max(0, Math.min(timeline.lastFrame, player.getCurrentFrame() + offset)));
      }
      else if (player && timeline.movie && e.key === "End") player.seekTo(timeline.lastFrame);
      else if (e.key === "Home" || e.key === "End") jump(e.key === "Home" ? 0 : timeline.pages.length - 1);
      else if (e.key === " " && !(e.target instanceof HTMLElement && e.target.closest("button,a"))) toggle();
      else if (allowFullscreen && e.key.toLowerCase() === "f") void fullscreen();
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  const fullLabel = chinese ? (full ? "退出全屏" : "全屏") : (full ? "Exit full screen" : "Full screen");
  return <div className="promeo-deck" ref={shell} data-page={position.page + 1}
      data-step={position.build + 1} data-settled={position.settled ? "yes" : "no"} data-dwell={dwell} data-waiting={waiting}
      style={{ "--ratio": width / height } as React.CSSProperties}>
    <style>{controlsStyle}</style>
    <PresentationSurface ref={setSurface} onClickCapture={event => {
      if (controls && (waiting || (timeline.stills && dwell > 0)) &&
          (event.target as Element).closest("[data-promeo-picture]")) {
        event.stopPropagation();
        toggle();
      }
    }}>
      <VideoPlayer {...props} document={project} controls={false} clickToPlay={controls && !(dwell === Infinity && timeline.isDeck)}
        ref={attach} allowFullscreen={false} />
    </PresentationSurface>
    {visible && <nav aria-label={chinese ? "放映控制" : "Presentation controls"}>
      <Transport player={player} fps={fps} lastFrame={timeline.lastFrame} chinese={chinese} waiting={waiting}
        slides={timeline.stills && dwell > 0 ? { index: position.page, pages: timeline.pages } : undefined}
        onToggle={toggle} onSeek={frame => {
          cancelAnimationFrame(scheduled.current);
          setWaitingAt(null);
          player?.seekTo(frame);
        }} />
      {timeline.pages.length > 1 || timeline.counts.some(n => n > 1) ?
        <PresentationNavigation position={position} buildsPerPage={timeline.counts} disabled={!player}
          compact keyboardShortcuts reportBlockedSteps pageTitles={timeline.titles} pageProgress={history.percentages} directorySurface={surface}
          labels={chinese ? zh : undefined} onMove={move} onSelectPage={page => jump(page)} /> : null}
      <div className="promeo-tools">
        {editor && <MarkerTools editor={editor} timeline={timeline} fps={fps} slides={timeline.stills && dwell>0} zh={chinese}/>}
        {(timeline.pages.length > 1 || timeline.hasMarkers) &&
          <PageDwell seconds={dwell} waiting={waiting} chinese={chinese} onChange={changeDwell} />}
        {tools}
        {allowFullscreen && <button type="button" aria-label={fullLabel} title={fullLabel + " (F)"}
          aria-keyshortcuts="F" onClick={fullscreen}>
          <PlayerIcon name={full ? "shrink" : "expand"} />
        </button>}
      </div>
    </nav>}
    {error && <div className="promeo-alert" role="alert">{error}</div>}
  </div>;
});

export const PresentationPlayer = forwardRef<PlayerRef, VideoPlayerProps & SceneOptions>(
  function PresentationPlayer({sceneHost, renderBlock, onComplete, ...props}, ref) {
    return props.document.schemaVersion >= 2
      ? <ScenePlayer {...props} ref={ref} sceneHost={sceneHost} renderBlock={renderBlock} onComplete={onComplete}/>
      : <VideoPresentation {...props} ref={ref}/>;
  },
);
