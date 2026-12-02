import { nodeData } from "./graph.js";
import { studioClip } from "./studio-clip.js";
import { VIDEO_KINDS, type SegmentData, type VideoGraph } from "./types.js";
import { VideoValidationError } from "./validation.js";

export interface LayerPlacementConflict {
  layerId: string;
  segmentIds: [string, string];
  startFrame: number;
  endFrame: number;
}

export class VideoLayerOverlapError extends VideoValidationError {
  constructor(readonly details: LayerPlacementConflict) {
    super("video_layer_overlap_conflict", "Clips on the same layer cannot overlap. Choose a free range or another layer.");
  }
}

interface Placement {
  id: string;
  layerId: string;
  start: number;
  end: number;
  data: SegmentData;
  transitionTarget?: string;
}

function placements(graph: VideoGraph) {
  const parents = new Map(graph.edges.map(edge => [edge.prerequisiteId, edge.dependentId]));
  const byId = new Map<string, Placement>();
  const byLayer = new Map<string, Placement[]>();
  for (const issue of graph.issues) {
    if (issue.kind !== VIDEO_KINDS.segment) continue;
    const layerId = parents.get(issue.id);
    if (!layerId) continue;
    const data = nodeData<SegmentData>(issue);
    const placement = { id: issue.id, layerId, start: data.startFrame, end: data.startFrame + data.durationInFrames, data };
    byId.set(issue.id, placement);
    const layer = byLayer.get(layerId) ?? [];
    if (!byLayer.has(layerId)) byLayer.set(layerId, layer);
    layer.push(placement);
  }
  for (const marker of byId.values()) {
    const transition = studioClip(marker.data).transition;
    if (!transition || marker.data.type !== "custom") continue;
    const from = byId.get(transition.from);
    const to = byId.get(transition.to);
    if (
      from && to &&
      [from.data.type, to.data.type].every(type => type === "video" || type === "image") &&
      from.layerId === marker.layerId && to.layerId === marker.layerId &&
      from.end === to.start && marker.start === to.start && marker.end <= to.end
    ) marker.transitionTarget = to.id;
  }
  return { byId, byLayer };
}

function isTransitionPair(a: Placement, b: Placement) {
  return a.transitionTarget === b.id || b.transitionTarget === a.id;
}

function* overlapPairs(layer: Placement[]) {
  layer.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
  for (let i = 0; i < layer.length; i++) {
    const first = layer[i]!;
    for (let j = i + 1; j < layer.length; j++) {
      const second = layer[j]!;
      if (second.start >= first.end) break;
      if (!isTransitionPair(first, second)) yield [first, second] as const;
    }
  }
}

/** Mark existing conflicts while keeping historical documents readable. */
export function overlappingLayerSegmentIds(graph: VideoGraph): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const layer of placements(graph).byLayer.values()) {
    let remaining = layer.length;
    for (const [a, b] of overlapPairs(layer)) {
      if (!ids.has(a.id)) { ids.add(a.id); remaining--; }
      if (!ids.has(b.id)) { ids.add(b.id); remaining--; }
      if (remaining === 0) break;
    }
  }
  return ids;
}

function unchanged(placement: Placement, before: Placement | undefined) {
  return before && placement.layerId === before.layerId &&
    placement.start === before.start && placement.end === before.end &&
    placement.transitionTarget === before.transitionTarget;
}

/** Check placement against the last saved graph, including merged concurrent edits. */
export function findLayerPlacementConflict(graph: VideoGraph, previous?: VideoGraph): LayerPlacementConflict | undefined {
  const before = previous ? placements(previous).byId : new Map<string, Placement>();
  for (const layer of placements(graph).byLayer.values()) {
    if (layer.every(placement => unchanged(placement, before.get(placement.id)))) continue;
    for (const [a, b] of overlapPairs(layer)) {
      const startFrame = Math.max(a.start, b.start);
      const endFrame = Math.min(a.end, b.end);
      const oldA = before.get(a.id);
      const oldB = before.get(b.id);
      if (
        oldA?.layerId === a.layerId && oldB?.layerId === a.layerId &&
        !isTransitionPair(oldA, oldB) &&
        startFrame >= Math.max(oldA.start, oldB.start) &&
        endFrame <= Math.min(oldA.end, oldB.end)
      ) continue;
      return { layerId: a.layerId, segmentIds: [a.id, b.id], startFrame, endFrame };
    }
  }
}

export function assertLayerPlacement(graph: VideoGraph, previous?: VideoGraph) {
  const conflict = findLayerPlacementConflict(graph, previous);
  if (conflict) throw new VideoLayerOverlapError(conflict);
}
