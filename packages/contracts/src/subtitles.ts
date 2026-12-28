import {
  addNode, defaultLayer, defaultSegment, duration, id, nodeData,
  projectData, segments, updateNode,
} from "./graph.js";
import {
  VIDEO_KINDS, type Cue, type LayerData, type SegmentData, type SegmentPlacement, type VideoDocument,
} from "./types.js";
import { parseDocument } from "./validation.js";

const time = (value: string) => {
  const timestamp = value.trim().replace(",", ".");
  if (!/^(?:\d+:)?[0-5]?\d:[0-5]?\d(?:\.\d+)?$/.test(timestamp)) return NaN;
  const t = timestamp.split(":").map(Number);
  return t.reduce((sum, n) => sum * 60 + n, 0);
};
export function parseSrt(srt: string, fps: number): Record<string, Cue> {
  const cues: Record<string, Cue> = {};
  for (const block of srt
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n\s*\n/)) {
    const lines = block.split("\n"),
      index = lines.findIndex((l) => l.includes("-->"));
    if (index < 0) continue;
    const [start, end] = lines[index]!.split("-->"),
      text = lines
        .slice(index + 1)
        .join("\n")
        .replace(/<[^>]*>/g, "").trim();
    if (!start || !end || !text) continue;
    const startFrame = Math.max(0, Math.round(time(start) * fps)),
      endFrame = Math.round(time(end.trim().split(/\s/)[0]!) * fps);
    if (
      !Number.isFinite(startFrame) ||
      !Number.isFinite(endFrame) ||
      endFrame <= startFrame
    )
      throw new Error("字幕时间无效");
    const key = id();
    cues[key] = { id: key, startFrame, endFrame, text };
  }
  if (!Object.keys(cues).length) throw new Error("没有找到有效字幕");
  return cues;
}

export const SUBTITLE_LIMIT = 2 * 1024 * 1024;

export function isSubtitleTrack(data: SegmentData) {
  return data.type === "caption" && data.props?.promeoSubtitle === true;
}

/** Older exports pair named text cues and subtitle bars on separate layers. */
export function subtitleTracks(clips: SegmentPlacement[]) {
  const visible = clips.filter(s => s.layerData.visible);
  const imported = visible.filter(s => !s.scene && isSubtitleTrack(s.data));
  const original = visible.filter(s => s.data.type === "caption" && !imported.includes(s));
  const range = (s: SegmentPlacement) => JSON.stringify([s.scene?.issue.id, s.startFrame, s.endFrame]);
  const bars = new Map(visible.filter(s => s.data.type === "shape" &&
    /^(?:caption|subtitle) background$/i.test(s.layerData.name) &&
    /^subtitle bar\b/i.test(s.data.name)).map(s => [range(s), s]));
  for (const clip of visible) {
    if (clip.data.type !== "text" || !/\bsubtitles?$/i.test(clip.layerData.name) ||
        !/\bcue \d+$/i.test(clip.data.name)) continue;
    const bar = bars.get(range(clip));
    if (bar) original.push(clip, bar);
  }
  return { imported, original };
}

/** Use project time, including transitions. Only replace the player-owned track. */
export function importSubtitles(document: VideoDocument, source: string, name = "captions.srt") {
  const { graph } = document;
  const { fps, width, height } = projectData(graph);
  const total = duration(graph);
  const cues = parseSrt(source, fps);
  for (const cue of Object.values(cues)) {
    if (cue.startFrame >= total) delete cues[cue.id];
    else cue.endFrame = Math.min(cue.endFrame, total);
  }
  if (!Object.keys(cues).length) throw new Error("字幕时间超出影片范围");
  const track = segments(graph).find(s => !s.scene && isSubtitleTrack(s.data));
  const timing = { name, cues, startFrame: 0, durationInFrames: total };
  if (track) {
    const visible = updateNode(document, track.layer.id, { visible: true });
    return parseDocument(updateNode(visible, track.issue.id, timing));
  }
  const orders = graph.issues.filter(i => i.kind === VIDEO_KINDS.layer)
    .map(i => nodeData<LayerData>(i).order);
  const layer = addNode(document, VIDEO_KINDS.layer,
    defaultLayer("Subtitles", Math.min(1e9, Math.max(0, ...orders) + 1)), graph.rootIssueId);
  const fontSize = Math.max(1, Math.round(Math.min(width / 37, height / 20)));
  return parseDocument(addNode(layer.document, VIDEO_KINDS.segment, {
    ...defaultSegment("caption", fps), ...timing, props: { promeoSubtitle: true },
    x: width * 0.045, y: height * 0.72, width: width * 0.91, height: height * 0.22,
    align: "center", fontSize, fontWeight: 600, color: "#ffffff",
    captionStyle: "plain", text: "",
  }, layer.issue.id).document);
}
