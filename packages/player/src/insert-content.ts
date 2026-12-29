import {
  clone, createIssue, defaultLayer, defaultScene, defaultSegment, duration, id, isSubtitleTrack,
  parseDocument, projectData, scenes, segments, VIDEO_KINDS,
  type SegmentData, type VideoDocument,
} from "@prompthon/promeo-contracts";
import { positionAt, presentationTimeline } from "./presentation-timeline.js";

export type InsertContent = {
  kind: "text" | "card" | "highlight" | "page" | "interlude";
  text?: string;
  title?: string;
  position?: "top" | "center" | "bottom";
  seconds?: number;
  color?: string;
  box?: {x: number; y: number; width: number; height: number};
};

export function checkContent(input: Record<string, unknown>): InsertContent {
  const {kind, text, title, color, position, seconds, box} = input;
  if (kind !== "text" && kind !== "card" && kind !== "highlight" && kind !== "page" && kind !== "interlude")
    throw new Error("Choose text, card, highlight, page or interlude.");
  if ((kind !== "highlight" || text !== undefined) && (typeof text !== "string" || !text.trim() || text.length > 600))
    throw new Error("Supply 1–600 characters of plain text.");
  if (title !== undefined && (typeof title !== "string" || title.length > 90))
    throw new Error("Title must be at most 90 characters.");
  if (color !== undefined && (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)))
    throw new Error("Use a six-digit hex color.");
  if (position !== undefined && position !== "top" && position !== "center" && position !== "bottom")
    throw new Error("Position must be top, center or bottom.");
  if (seconds !== undefined && (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0 || seconds > 600))
    throw new Error("Choose a duration above zero and at most 600 seconds.");
  if (kind === "highlight") {
    if (!box || typeof box !== "object" || Array.isArray(box)) throw new Error("Supply a box in percent.");
    const b = box as Record<string, number>;
    if (Object.keys(b).length !== 4 || ![b.x,b.y,b.width,b.height].every(Number.isFinite) ||
        b.x < 0 || b.y < 0 || b.width <= 0 || b.height <= 0 || b.x + b.width > 100 || b.y + b.height > 100)
      throw new Error("The highlight box must be inside the picture (0–100 percent).");
  }
  return { kind, text: typeof text === "string" ? text.trim() : "", title: title?.trim(),
    seconds, position, color, box: kind === "highlight" ? box as InsertContent["box"] : undefined };
}

// Move later clips and split any clip/cue which crosses a new silent interval.
// Never retime an unrecognized authored track or an animation.
function openGap(document: VideoDocument, cut: number, length: number, movie: boolean) {
  const {graph} = document;
  const {fps} = projectData(graph);
  for (const s of segments(graph)) {
    const d = s.data;
    if (s.scene && !movie) continue;
    if (movie && ((d.type === "video" && d.props.promeoMovie === true && d.speed === 1) ||
        (d.type === "text" && d.props.promeoAnnotation === true))) {
      if (d.enter.type !== "none" || d.exit.type !== "none" || d.fadeInFrames ||
          d.fadeOutFrames || Object.keys(d.keyframes).length) throw new Error("Use a card overlay on animated tracks.");
      if (s.startFrame >= cut) d.startFrame += length;
      else if (s.endFrame > cut) {
        const offset = cut - s.startFrame;
        const tail = createIssue(VIDEO_KINDS.segment, {...d, startFrame:d.startFrame + offset + length,
          durationInFrames:d.durationInFrames - offset,
          sourceStartSeconds:d.sourceStartSeconds + (d.type === "video" ? offset/fps : 0)});
        graph.issues.push(tail);
        graph.edges.push({prerequisiteId:tail.id, dependentId:s.layer.id});
        d.durationInFrames = offset;
      }
      continue;
    }
    if (!isSubtitleTrack(s.data) || s.startFrame || Object.values(s.data.cues).some(c => c.words))
      throw new Error("This file has timed tracks. Use a card overlay to keep them aligned.");
    for (const c of Object.values(d.cues)) {
      if (c.startFrame >= cut) { c.startFrame += length; c.endFrame += length; }
      else if (c.endFrame > cut) {
        const key = id();
        d.cues[key] = {...c, id: key, startFrame: cut + length, endFrame: c.endFrame + length};
        c.endFrame = cut;
      }
    }
    d.durationInFrames += length;
  }
}

function fontFor(text: string, width: number, height: number, preferred: number) {
  const lengths = text.split("\n").map(line =>
    Array.from(line).reduce((n, c) => n + (c.charCodeAt(0) < 128 ? .61 : 1.04), 0));
  let size = Math.max(1, Math.floor(preferred));
  while (size > 1 && lengths.reduce((n, l) => n + Math.max(1, Math.ceil(l * size / width)), 0) * size * 1.32 > height) size--;
  return size;
}

/** Produce standard editable layers. Annotations never add a presentation pause. */
export function insertContent(source: VideoDocument, frame: number, spec: InsertContent) {
  const timeline = presentationTimeline(source.graph);
  const page = positionAt(timeline, frame).page;
  const document = clone(source);
  const {graph} = document;
  const {width: w, height: h, fps} = projectData(graph);
  const ordered = scenes(graph);
  const owner = ordered[page];
  const newPage = spec.kind === "page";
  const caption = (spec.title || spec.text || "Highlight").replace(/\s+/g, " ").slice(0, 80);
  const cut = owner?.endFrame ?? duration(graph);
  const length = Math.max(1, Math.round((spec.seconds ?? 4) * fps));
  let target = frame, parent = graph.rootIssueId, start = frame;
  let span = Math.min(duration(graph) - frame, length);
  if (newPage) {
    if (!timeline.stills || !owner) throw new Error("New pages require an imported slide deck. Use a card at this frame instead.");
    openGap(document, cut, length, false);
    ordered.forEach((s, i) => { s.data.order = i > page ? i + 1 : i; });
    const scene = createIssue(VIDEO_KINDS.scene, {...defaultScene(caption, page + 1, fps), durationInFrames: length});
    graph.issues.push(scene);
    graph.edges.push({ prerequisiteId: scene.id, dependentId: graph.rootIssueId });
    const marker = id();
    const project = projectData(graph);
    (project.interactionMarkers ??= {})[marker] = {id: marker, kind:"pause", sceneId: scene.id, localFrame: 0};
    target = cut;
    parent = scene.id;
    start = 0;
    span = length;
  } else if (spec.kind === "interlude") {
    if (!timeline.importedMovie || !owner) throw new Error("Interludes require a plain imported movie. Use a card overlay instead.");
    openGap(document, frame, length, true);
    owner.data.durationInFrames += length;
    span = length;
  } else if (timeline.stills && owner) {
    parent = owner.issue.id;
    start = frame - owner.startFrame;
    span = Math.min(cut - frame, spec.seconds ? length : Infinity);
  }
  const order = Math.max(0, ...segments(graph).map(s => s.layerData.order)) + 1;
  const layer = createIssue(VIDEO_KINDS.layer, defaultLayer(caption, order));
  graph.issues.push(layer);
  graph.edges.push({prerequisiteId: layer.id, dependentId: parent});
  let index = 0;
  function add(patch: Partial<SegmentData>, pageBase = false) {
    const data: SegmentData = {
      ...defaultSegment("text", fps), name: caption, text: "", order: index++,
      startFrame: start, durationInFrames: span, align: "center", fontWeight: 600,
      ...patch, props: pageBase ? {promeoSlide: true, promeoTitlePage: true} : {promeoAnnotation: true},
    };
    const node = createIssue(VIDEO_KINDS.segment, data);
    graph.issues.push(node);
    graph.edges.push({ prerequisiteId: node.id, dependentId: layer.id });
  }
  const accent = spec.color ?? "#83f3be";
  const text = spec.text ?? "";
  if (spec.kind === "highlight") {
    const box = spec.box!;
    add({x: w * box.x / 100, y: h * box.y / 100, width: Math.max(1, w * box.width / 100),
      height: Math.max(1, h * box.height / 100), borderRadius: h * .012,
      borderWidth: Math.max(2, h * .006), borderColor: accent});
  } else if (spec.kind === "text") {
    const size = fontFor(text, w * .82, h * .27, Math.min(h * .055, w * .075));
    const lines = text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length * size / (w * .82))), 0);
    const height = Math.min(h * .34, size * 1.3 * lines + h * .032);
    const y = spec.position === "top" ? h * .08 : spec.position === "center" ? (h - height) / 2 : h * .9 - height;
    add({x: w * .065, y, width: w * .87, height, background: "#101817ed", borderRadius: h * .019});
    add({text, fontSize: size, x: w * .09, y: y + h * .016, width: w * .82, height: height - h * .016,
      color: spec.color || "#ffffff"});
  } else {
    add({x:0, y:0, width:w, height:h, background:"#10251f"}, newPage);
    if (spec.title) add({text:spec.title, x:w*.08, y:h*.18, width:w*.84, height:h*.23,
      fontSize:fontFor(spec.title, w*.84, h*.23, h*.082), color:accent});
    add({text, x:w*.1, y:h*(spec.title ? .46 : .32), width:w*.8, height:h*.46,
      fontSize:fontFor(text, w*.8, h*.46, h*(spec.title ? .052 : .075)), color:"#f4faf7"});
  }
  return {document:parseDocument(document), title:caption, frame:target, span,
    shift:newPage || spec.kind === "interlude" ? length : 0};
}
