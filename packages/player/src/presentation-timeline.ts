import {
  duration, resolveInteractionMarkers, scenes, segments, type ResolvedInteractionMarker, type VideoGraph,
} from "@prompthon/promeo-contracts";
import type { PresentationPosition } from "./presentation-navigation.js";

/** Page and build anchors always use the original composition clock, including overlaps. */
export function presentationTimeline(graph: VideoGraph) {
  const placements = scenes(graph);
  const { stops } = resolveInteractionMarkers(graph, placements);
  const pages = placements.map(({ issue, data, startFrame }) => ({
    title: data.name || issue.title, startFrame, previewFrame: startFrame, frames: [] as number[],
  }));
  const owners = new Map(placements.map((s, index) => [s.issue.id, index]));
  const atStop = new Map<number, number>();
  for (const stop of stops) {
    const page = owners.get(stop.sceneId)!;
    pages[page]!.frames.push(stop.frame);
    atStop.set(stop.frame, page);
  }
  // Title-only storyboards can end with an unmarked slide. Its first animation
  // frame is blank. For a paused preview show the title after its entrance,
  // without adding a hold or skipping any audio in mixed-media presentations.
  if (stops.length && pages.some(page => !page.frames.length)) {
    const clips = segments(graph).filter(s => s.layerData.visible && s.data.type !== "caption");
    if (clips.every(s => s.scene && s.data.type === "text")) {
      for (const { scene, data, startFrame, endFrame } of clips) {
        const index = owners.get(scene!.issue.id)!;
        const page = pages[index]!;
        const enter = data.enter;
        const frame = startFrame + enter.delayInFrames + enter.durationInFrames;
        if (enter.type !== "none" && startFrame === page.startFrame &&
            frame < Math.min(endFrame, pages[index + 1]?.startFrame ?? Infinity, page.frames[0] ?? Infinity)) {
          page.previewFrame = Math.max(page.previewFrame, frame);
        }
      }
    }
  }
  // Wait once on the completed page, even when it has several animation builds.
  // Unmarked pages use the last frame before the next scene begins.
  const lastByScene = new Map(stops.map(stop => [stop.sceneId, stop]));
  const pageEnds: ResolvedInteractionMarker[] = placements.map((scene, i) => {
    const authored = lastByScene.get(scene.issue.id);
    if (authored) return authored;
    const frame = (pages[i + 1]?.startFrame ?? scene.endFrame) - 1;
    return { id: scene.issue.id, sceneId: scene.issue.id, kind: "pause",
      localFrame: frame - scene.startFrame, frame };
  });
  // A transition may put the outgoing scene's last marker inside its neighbour.
  // SectionPlayback requires a strictly ordered list. There is no page after the last.
  const pageHolds = pageEnds.slice(0, -1).sort((a, b) => a.frame - b.frame);
  const clips = segments(graph).filter(s => s.layerData.visible && s.data.type !== "caption" &&
    !(s.data.type === "text" && s.data.props?.promeoAnnotation === true));
  const stills = pages.length > 0 && clips.length === pages.length &&
    pages.every(p => p.frames.length === 1 && p.frames[0] === p.startFrame) &&
    clips.every(s => s.scene && (s.data.type === "image" ||
      (s.data.type === "text" && s.data.props?.promeoTitlePage === true)) && s.data.props?.promeoSlide === true &&
      s.data.startFrame === 0 && s.scene.data.durationInFrames === s.data.durationInFrames &&
      s.scene.data.transition.type === "none" && s.data.enter.type === "none" &&
      s.data.exit.type === "none" && !Object.keys(s.data.keyframes).length);
  const movie = !stops.length && pages.length === 1 && clips.length > 0 && clips.every(s => s.data.type === "video");
  const importedMovie = movie && clips.every(s => s.scene && s.data.props?.promeoMovie === true &&
    s.data.speed === 1 && !s.data.freeze && !s.data.loop && !Object.keys(s.data.keyframes).length);
  return {
    pages, pageHolds, stills, movie, importedMovie, holds: stops.length ? stops : pageEnds, atStop,
    lastFrame: duration(graph) - 1, hasMarkers: stops.length > 0,
    isDeck: pages.length > 1 && pages.every(page => page.frames.length > 0),
    titles: pages.map(p => p.title),
    counts: pages.map(p => Math.max(1, p.frames.length)),
  };
}
type Timeline = ReturnType<typeof presentationTimeline>;

export function playbackStops(timeline: Timeline, dwell: number) {
  if (dwell === 0) return [];
  return dwell === Infinity ? timeline.holds : timeline.pageHolds;
}

// First index satisfying a monotonic predicate, or length. Called on playback ticks.
function first(length: number, match: (index: number) => boolean) {
  let lo = 0, hi = length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (match(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

export function positionAt({ pages, atStop }: Timeline, frame: number): PresentationPosition {
  const page = atStop.get(frame) ?? Math.max(0, first(pages.length, i => pages[i]!.startFrame > frame) - 1);
  const ends = pages[page]?.frames ?? [];
  const build = Math.max(0, Math.min(ends.length - 1, first(ends.length, i => ends[i]! >= frame)));
  // Explicit step commands always walk the builds, even during continuous playback.
  return { page, build, auto: false };
}

export function presentationTarget(
  { pages }: Timeline, page: number, build: number, still: boolean,
) {
  const { frames, startFrame, previewFrame } = pages[page]!;
  const end = frames[build];
  if (end === undefined) return { frame: previewFrame, animate: false };
  const start = build === 0 ? startFrame : frames[build - 1]! + 1;
  return { frame: still ? end : start, animate: !still && start < end };
}
