import {
  clone, defaultSegment, id, nodeData, projectData, removeNode, scenes, segments,
  studioClip, supportsStudioClip, updateStudioClip,
  type AssetRef, type LayerData, type SegmentData, type SegmentPlacement, type StudioClip, type VideoDocument,
} from "@prompthon/promeo-contracts";
import { addLayer, deleteSegments, insertSegment, moveClip, patchSegments, splitSegment, trimSegment } from "./commands.js";

export function selectedClips(doc: VideoDocument, selection: string[], linked = false) {
  const all = segments(doc.graph);
  const groups = new Set(all.filter(s => selection.includes(s.issue.id)).map(s => s.data.groupId).filter(Boolean));
  return all.filter(s => selection.includes(s.issue.id) || linked && s.data.groupId && groups.has(s.data.groupId));
}

export function removeDanglingTransitions(doc: VideoDocument) {
  const clips = segments(doc.graph);
  const byId = new Map(clips.map(c => [c.issue.id, c]));
  for (const marker of clips) {
    const transition = studioClip(marker.data).transition;
    if (!transition) continue;
    const a = byId.get(transition.from), b = byId.get(transition.to);
    if (!a || !b || a.layer.id !== marker.layer.id || b.layer.id !== marker.layer.id ||
        a.endFrame !== b.startFrame || marker.startFrame !== b.startFrame ||
        transitionLimit(doc, a, b) < marker.data.durationInFrames) {
      doc = removeNode(doc, marker.issue.id);
    }
  }
  return doc;
}

export function splitAt(doc: VideoDocument, selection: string[], frame: number) {
  const all = segments(doc.graph);
  const clips = (selection.length ? selectedClips(doc, selection) : all.filter(s => !s.layerData.locked))
    .filter(c => frame > c.startFrame && frame < c.endFrame && !studioClip(c.data).transition);
  if (clips.some(c => c.layerData.locked)) throw new Error("Unlock the selected track first.");
  return removeDanglingTransitions(clips.reduce((next, clip) => splitSegment(next, clip.issue.id, frame), doc));
}

export function rippleTrim(doc: VideoDocument, selection: string[], frame: number, side: "start" | "end") {
  const all = segments(doc.graph);
  const targets = (selection.length ? selectedClips(doc, selection) : all)
    .filter(s => s.startFrame < frame && s.endFrame > frame && !studioClip(s.data).transition);
  if (!selection.length && targets.length > 1) throw new Error("Select the clips to trim.");
  if (targets.some(s => s.layerData.locked)) throw new Error("Unlock the selected track first.");
  let next = doc;
  for (const clip of targets) {
    const current = segments(next.graph).find(x => x.issue.id === clip.issue.id)!;
    const delta = frame - (side === "start" ? clip.startFrame : clip.endFrame);
    next = trimWithRipple(next, current, side, delta);
  }
  return removeDanglingTransitions(next);
}

export function trimWithRipple(doc: VideoDocument, clip: SegmentPlacement, side: "start" | "end", delta: number) {
  if (studioClip(clip.data).transition) {
    const pair = transitionPair(doc, [clip.issue.id]);
    if (!pair || side === "start" || clip.layerData.locked) return doc;
    return patchSegments(doc, [clip.issue.id], {
      durationInFrames: Math.max(1, Math.min(transitionLimit(doc, ...pair), clip.data.durationInFrames + delta)),
    });
  }
  let next = trimSegment(doc, clip.issue.id, side, delta);
  if (!clip.layerData.magnetic) return removeDanglingTransitions(next);
  const current = segments(next.graph).find(c => c.issue.id === clip.issue.id)!;
  const change = current.data.durationInFrames - clip.data.durationInFrames;
  if (!change) return next;
  const followers = segments(doc.graph).filter(c => c.layer.id === clip.layer.id &&
    c.startFrame >= clip.endFrame && !studioClip(c.data).transition);
  if (side === "start") next = patchSegments(next, [clip.issue.id], { startFrame: clip.data.startFrame });
  for (const c of followers) {
    next = patchSegments(next, [c.issue.id], { startFrame: Math.max(0, c.data.startFrame + change) });
  }
  return removeDanglingTransitions(next);
}

export function deleteClips(doc: VideoDocument, selection: string[], ripple = false) {
  const clips = selectedClips(doc, selection);
  if (clips.some(c => c.layerData.locked)) throw new Error("Unlock the selected track first.");
  const ids = new Set(clips.map(c => c.issue.id));
  let next = clips.reduce((value, c) => removeNode(value, c.issue.id), doc);
  for (const c of segments(doc.graph)) {
    if (ids.has(c.issue.id) || c.layerData.locked || (!ripple && !c.layerData.magnetic)) continue;
    const gaps = clips.filter(x => x.layer.id === c.layer.id && x.endFrame <= c.startFrame && !studioClip(x.data).transition)
      .sort((a, b) => a.startFrame - b.startFrame);
    let end = 0, shift = 0;
    for (const gap of gaps) {
      shift += Math.max(0, gap.endFrame - Math.max(end, gap.startFrame));
      end = Math.max(end, gap.endFrame);
    }
    if (shift) next = patchSegments(next, [c.issue.id], { startFrame: c.data.startFrame - shift });
  }
  return removeDanglingTransitions(next);
}

export function dragClips(doc: VideoDocument, selection: string[], lead: string, dest: string, delta: number, linked = true) {
  const moving = selectedClips(doc, selection, linked);
  const target = doc.graph.issues.find(i => i.id === dest);
  if (!target || nodeData<LayerData>(target).locked || moving.some(c => c.layerData.locked))
    throw new Error("Unlock the selected track first.");
  if (moving.some(c => studioClip(c.data).transition)) return doc;
  const sceneOffsets = new Map(scenes(doc.graph).map(s => [s.issue.id, s.startFrame]));
  const targetSceneId = doc.graph.edges.find(e => e.prerequisiteId === dest)?.dependentId;
  const targetStart = sceneOffsets.get(targetSceneId ?? "") ?? 0;
  const placements = moving.map(c => ({
    c,
    layer: c.issue.id === lead ? dest : c.layer.id,
    localStart: c.startFrame - (c.issue.id === lead ? targetStart : c.scene?.startFrame ?? 0),
  }));
  const shift = Math.max(delta, ...placements.map(p => -p.localStart));
  if (placements.length === 1) {
    const p = placements[0]!;
    return removeDanglingTransitions(moveClip(doc, p.c.issue.id, p.layer, p.localStart + shift));
  }
  // Apply a block move to its original positions; per-clip ripple would shift the same group repeatedly.
  let next = doc;
  for (const p of placements) {
    const startFrame = p.localStart + shift;
    next = patchSegments(next, [p.c.issue.id], { startFrame });
    if (p.c.layer.id !== p.layer) {
      next = clone(next);
      const edge = next.graph.edges.find(edge => edge.prerequisiteId === p.c.issue.id)!;
      edge.dependentId = p.layer;
      next = patchSegments(next, [p.c.issue.id], { startFrame });
    }
  }
  return removeDanglingTransitions(next);
}

export function patchStudio(doc: VideoDocument, selection: string[], change: (data: SegmentData) => Partial<StudioClip>) {
  const clips = selectedClips(doc, selection).filter(c => supportsStudioClip(c.data));
  if (clips.some(c => c.layerData.locked)) throw new Error("Unlock the selected track first.");
  return clips.reduce((next, c) => patchSegments(next, [c.issue.id], updateStudioClip(c.data, change(c.data))), doc);
}

export function freezeAt(doc: VideoDocument, selection: string[], frame: number) {
  const clip = selectedClips(doc, selection).find(c => c.data.type === "video" && frame >= c.startFrame && frame < c.endFrame);
  if (!clip) throw new Error("Place the playhead inside a video clip.");
  if (clip.layerData.locked) throw new Error("Unlock the selected track first.");
  const { data } = clip;
  const p = studioClip(data);
  const skip = (frame - clip.startFrame) / projectData(doc.graph).fps;
  return patchSegments(doc, [clip.issue.id], p.media
    ? updateStudioClip({ ...data, freeze: true }, { media: { ...p.media, offset: p.media.offset + skip } })
    : { freeze: true, sourceStartSeconds: data.sourceStartSeconds + skip * data.speed });
}

export function transitionPair(doc: VideoDocument, selection: string[]): [SegmentPlacement, SegmentPlacement] | null {
  const all = segments(doc.graph);
  let clips = all.filter(c => selection.includes(c.issue.id)).sort((a, b) => a.startFrame - b.startFrame);
  const marker = clips.length === 1 ? studioClip(clips[0]!.data).transition : undefined;
  if (marker) clips = all.filter(c => [marker.from, marker.to].includes(c.issue.id)).sort((a, b) => a.startFrame - b.startFrame);
  const [a, b] = clips;
  if (clips.length !== 2 || !a || !b || a.layer.id !== b.layer.id || a.layerData.locked ||
      a.endFrame !== b.startFrame || ![a, b].every(c => ["image", "video"].includes(c.data.type))) return null;
  return [a, b];
}

export function transitionLimit(doc: VideoDocument, from: SegmentPlacement, to: SegmentPlacement) {
  const fps = projectData(doc.graph).fps;
  const p = studioClip(from.data).media;
  const available = from.data.type === "image" || from.data.freeze || from.data.loop
    ? fps * 3
    : p
      ? Math.floor((p.frames / p.fps - p.offset) * fps) - from.data.durationInFrames
      : Math.floor(((from.data.asset?.durationSeconds ?? 0) - from.data.sourceStartSeconds) * fps / from.data.speed) - from.data.durationInFrames;
  return Math.max(0, Math.min(available, to.data.durationInFrames, Math.round(fps * 3)));
}

export function putTransition(doc: VideoDocument, selection: string[], kind: NonNullable<StudioClip["transition"]>["kind"]) {
  const pair = transitionPair(doc, selection);
  if (!pair) throw new Error("Select two adjacent visual clips on an unlocked track.");
  const [from, to] = pair;
  const limit = transitionLimit(doc, from, to);
  if (!limit) throw new Error("The outgoing clip needs unused source frames. Trim its right edge and move the next clip to the cut.");
  const fps = projectData(doc.graph).fps;
  const existing = segments(doc.graph).find(c => studioClip(c.data).transition?.to === to.issue.id);
  const transition = { from: from.issue.id, to: to.issue.id, kind };
  if (existing) {
    return { document: patchSegments(doc, [existing.issue.id], updateStudioClip(existing.data, { transition })), issueId: existing.issue.id };
  }
  const result = insertSegment(doc, to.layer.id, updateStudioClip({
    ...defaultSegment("custom", fps), name: kind, startFrame: to.data.startFrame,
    durationInFrames: Math.min(limit, Math.round(fps / 2)), order: to.data.order + 1,
  }, { transition }));
  return { document: result.document, issueId: result.issue.id };
}

export function addAdjustment(doc: VideoDocument, sceneId: string | null, frame: number, effects: StudioClip["effects"]) {
  const project = projectData(doc.graph);
  const scene = scenes(doc.graph).find(s => s.issue.id === sceneId);
  const layer = addLayer(doc, scene?.issue.id ?? null);
  return insertSegment(layer.document, layer.issue.id, updateStudioClip({
    ...defaultSegment("custom", project.fps),
    name: "Adjustment",
    startFrame: Math.max(0, frame - (scene?.startFrame ?? 0)),
    durationInFrames: Math.max(1, Math.round(project.fps * 3)),
    width: project.width, height: project.height,
  }, { adjustment: { strength: 1, fade: 0 }, effects }));
}

export function mergeClips(doc: VideoDocument, selection: string[]) {
  const clips = selectedClips(doc, selection).sort((a, b) => a.startFrame - b.startFrame);
  const first = clips[0], p = projectData(doc.graph);
  if (!first || clips.length < 2 || clips.length > 64 || clips.some(c =>
    c.layer.id !== first.layer.id || c.layerData.locked || !supportsStudioClip(c.data) ||
    c.data.groupId || ["compound", "adjustment", "transition", "detachedFrom", "detachedVolume"].some(k => k in studioClip(c.data))))
    throw new Error("Select between two and 64 unlinked clips on one unlocked track.");
  const rendererAssets: Record<string, AssetRef> = {};
  for (const c of clips) {
    for (const a of [c.data.asset, c.data.fontAsset, ...Object.values(c.data.rendererAssets ?? {}), ...Object.values(c.data.sourceFiles ?? {})]) {
      if (a) rendererAssets[`${a.id}@${a.version}`] = a;
    }
  }
  const next = clips.reduce((working, clip) => removeNode(working, clip.issue.id), doc);
  return insertSegment(removeDanglingTransitions(next), first.layer.id, updateStudioClip({
    ...defaultSegment("custom", p.fps), name: "Compound clip", startFrame: first.data.startFrame,
    width: p.width, height: p.height, order: first.data.order,
    durationInFrames: Math.max(...clips.map(c => c.endFrame)) - first.startFrame, rendererAssets,
  }, { compound: clips.map(c => ({ id: c.issue.id, data: { ...c.data, startFrame: c.startFrame - first.startFrame } })) }));
}

export function expandCompound(doc: VideoDocument, id: string) {
  const clip = selectedClips(doc, [id])[0];
  const children = clip && studioClip(clip.data).compound;
  if (!clip || !children || clip.layerData.locked) return { document: doc, selected: [] };
  let next = removeNode(doc, id);
  const selected: string[] = [];
  for (const child of children) {
    const result = insertSegment(next, clip.layer.id, { ...child.data, startFrame: child.data.startFrame + clip.data.startFrame });
    next = result.document;
    selected.push(result.issue.id);
  }
  return { document: next, selected };
}

export function setLinked(doc: VideoDocument, ids: string[], linked: boolean) {
  const clips = selectedClips(doc, ids, !linked);
  if (clips.some(c => c.layerData.locked)) throw new Error("Unlock the selected track first.");
  return patchSegments(doc, clips.map(c => c.issue.id), { groupId: linked ? id() : undefined });
}

export function toggleAudio(doc: VideoDocument, issueId: string) {
  const clip = selectedClips(doc, [issueId])[0];
  if (!clip || clip.data.type !== "video" || !clip.data.asset || clip.layerData.locked ||
      !supportsStudioClip(clip.data)) throw new Error("Select a video clip on an unlocked track.");
  const profile = studioClip(clip.data);
  const pair = segments(doc.graph).find(c => studioClip(c.data).detachedFrom === issueId);
  if (pair?.layerData.locked) throw new Error("Unlock the audio track first.");
  if (profile.detachedVolume !== undefined) {
    const restored = updateStudioClip({ ...clip.data, volume: profile.detachedVolume, groupId: undefined }, { detachedVolume: undefined });
    return patchSegments(pair ? removeNode(doc, pair.issue.id) : doc, [issueId], restored);
  }
  const groupId = clip.data.groupId ?? id();
  const next = patchSegments(doc, [issueId], updateStudioClip({ ...clip.data, volume: 0, groupId }, { detachedVolume: clip.data.volume }));
  const layer = addLayer(next, clip.scene?.issue.id ?? null);
  return insertSegment(layer.document, layer.issue.id, updateStudioClip({
    ...defaultSegment("audio", projectData(doc.graph).fps),
    name: `${clip.data.name} · Audio`, asset: clip.data.asset, startFrame: clip.data.startFrame,
    durationInFrames: clip.data.durationInFrames, sourceStartSeconds: clip.data.sourceStartSeconds,
    speed: clip.data.speed, volume: clip.data.volume, fadeInFrames: clip.data.fadeInFrames,
    fadeOutFrames: clip.data.fadeOutFrames, loop: clip.data.loop, groupId,
    rendererAssets: profile.media ? clip.data.rendererAssets : undefined,
  }, { detachedFrom: clip.issue.id, media: profile.media })).document;
}

export function formatTimecode(frame: number, fps: number) {
  const total = Math.max(0, Math.floor(frame));
  const seconds = Math.floor(total / fps);
  const field = (v: number) => String(v).padStart(2, "0");
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60,
    Math.max(0, total - Math.ceil(seconds * fps))].map(field).join(":");
}

export function parseTimecode(code: string, fps: number) {
  if (/^\d+(\.\d+)?$/.test(code)) return Math.round(Number(code) * fps);
  const groups = code.split(":");
  if (groups.length !== 4 || !groups.every(g => /^\d+$/.test(g))) return null;
  const [h, m, s, f] = groups.map(Number) as [number, number, number, number];
  if (m >= 60 || s >= 60 || f >= Math.ceil(fps)) return null;
  return Math.ceil((h * 3600 + m * 60 + s) * fps) + f;
}
