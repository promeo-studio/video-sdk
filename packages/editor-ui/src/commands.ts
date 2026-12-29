import { keyframeValue } from "@prompthon/promeo-renderer";
import {
  clone,
  id,
  nodeData,
  setNodeData,
  children,
  parentId,
  scenes,
  segments,
  projectData,
  defaultLayer,
  defaultScene,
  defaultSegment,
  createIssue,
  addNode,
  updateNode,
  removeNode,
  moveSegment,
  VIDEO_KINDS,
  studioClip,
  updateStudioClip,
  isStudioRenderer,
  type VideoDocument,
  type SegmentData,
  type LayerData,
  type SceneData,
} from "@prompthon/promeo-contracts";
export function ensureSceneDuration(
  d: VideoDocument,
  layerId: string,
  end: number,
) {
  const scene = d.graph.issues.find((i) => i.id === parentId(d.graph, layerId));
  if (scene?.kind === VIDEO_KINDS.scene) {
    const s = nodeData<SceneData>(scene);
    if (s.durationInFrames < end)
      Object.assign(scene, setNodeData(scene, { ...s, durationInFrames: end }));
  }
  return d;
}
function withoutUnsetFields(data: SegmentData): SegmentData {
  const clean = { ...data };
  for (const key of Object.keys(clean) as (keyof SegmentData)[]) {
    if (clean[key] === undefined) delete clean[key];
  }
  return clean;
}
export function insertSegment(
  doc: VideoDocument,
  layer: string,
  data: SegmentData,
) {
  const next = addNode(doc, VIDEO_KINDS.segment, withoutUnsetFields(data), layer);
  ensureSceneDuration(
    next.document,
    layer,
    data.startFrame + data.durationInFrames,
  );
  return next;
}
export function patchSegments(
  doc: VideoDocument,
  ids: string[],
  patch: Partial<SegmentData>,
) {
  let next = clone(doc);
  for (const issueId of ids) {
    const i = next.graph.issues.find((i) => i.id === issueId);
    if (!i) continue;
    const d = nodeData<SegmentData>(i),
      layer = next.graph.issues.find(
        (i) => i.id === parentId(next.graph, issueId),
      );
    if (layer && nodeData<LayerData>(layer).locked) continue;
    let changed = { ...d, ...patch };
    if (patch.text !== undefined && patch.text !== d.text && isStudioRenderer(changed.renderer) && studioClip(changed).runs?.length)
      changed = updateStudioClip(changed, { runs: undefined });
    Object.assign(i, setNodeData(i, withoutUnsetFields(changed)));
    ensureSceneDuration(
      next,
      parentId(next.graph, issueId)!,
      (patch.startFrame ?? d.startFrame) +
        (patch.durationInFrames ?? d.durationInFrames),
    );
  }
  return next;
}
export function duplicateSegments(doc: VideoDocument, ids: string[]) {
  const next = clone(doc),
    selected: string[] = [];
  const placements = segments(doc.graph).filter((clip) => ids.includes(clip.issue.id));
  if (placements.some((clip) => clip.layerData.locked || studioClip(clip.data).transition))
    return { document: doc, selected: ids };
  for (const original of placements.map((clip) => clip.issue)) {
    const data = clone(nodeData<SegmentData>(original)),
      layer = parentId(doc.graph, original.id)!;
    data.name += " 副本";
    data.startFrame += data.durationInFrames;
    const copy = createIssue(VIDEO_KINDS.segment, data);
    selected.push(copy.id);
    next.graph.issues.push(copy);
    next.graph.edges.push({ prerequisiteId: copy.id, dependentId: layer });
    ensureSceneDuration(next, layer, data.startFrame + data.durationInFrames);
  }
  return { document: next, selected };
}
export function splitSegment(
  doc: VideoDocument,
  issueId: string,
  frame: number,
) {
  const next = clone(doc),
    item = next.graph.issues.find((i) => i.id === issueId);
  if (!item) return next;
  const placement = segments(next.graph).find((s) => s.issue.id === issueId);
  if (!placement || placement.layerData.locked || studioClip(placement.data).transition) return doc;
  const a = placement.data,
    cut = frame - placement.startFrame;
  if (cut <= 0 || cut >= a.durationInFrames) return next;
  const fps = projectData(doc.graph).fps;
  const left = cropped(a, 0, cut, fps),
    right = cropped(a, cut, a.durationInFrames - cut, fps);
  right.startFrame += cut;
  if (!a.freeze && !studioClip(a).media) right.sourceStartSeconds += (cut / fps) * a.speed;
  right.name += " · 2";
  left.fadeOutFrames = 0;
  right.fadeInFrames = 0;
  Object.assign(item, setNodeData(item, left));
  const copy = createIssue(VIDEO_KINDS.segment, right);
  next.graph.issues.push(copy);
  next.graph.edges.push({
    prerequisiteId: copy.id,
    dependentId: parentId(next.graph, item.id)!,
  });
  return next;
}
function cropped(data: SegmentData, offset: number, length: number, fps: number): SegmentData {
  const d = clone(data);
  d.durationInFrames = length;
  d.fadeInFrames = Math.min(d.fadeInFrames, length);
  d.fadeOutFrames = Math.min(d.fadeOutFrames, length);
  d.cues = {};
  for (const cue of Object.values(data.cues)) {
    const startFrame = Math.max(0, cue.startFrame - offset),
      endFrame = Math.min(length, cue.endFrame - offset);
    if (endFrame <= startFrame) continue;
    const words = Object.fromEntries(
      Object.entries(cue.words ?? {})
        .filter(
          ([, w]) => w.endFrame > offset && w.startFrame < offset + length,
        )
        .map(([key, w]) => [
          key,
          {
            ...w,
            startFrame: Math.max(startFrame, w.startFrame - offset),
            endFrame: Math.min(endFrame, w.endFrame - offset),
          },
        ]),
    );
    d.cues[cue.id] = {
      ...cue,
      startFrame,
      endFrame,
      ...(Object.keys(words).length ? { words } : { words: {} }),
    };
  }
  // Keep off-clip anchors: translating the whole curve preserves every easing
  // and color sample exactly when trimming or splitting through an interval.
  d.keyframes = Object.fromEntries(
    Object.entries(data.keyframes).map(([property, keys]) => [
      property,
      Object.fromEntries(
        Object.entries(keys).map(([key, k]) => [
          key,
          { ...k, frame: k.frame - offset },
        ]),
      ),
    ]),
  );
  const profile = studioClip(data);
  if (profile.media) {
    const { parameters } = profile.media;
    if (profile.media.recipe === "retime" && Array.isArray(parameters.points)) {
      const points = parameters.points as unknown as { frame: number; rate: number }[];
      if (points.length >= 2 && offset >= 0 && offset + length <= data.durationInFrames) {
        let distance = 0;
        for (const [index, b] of points.slice(1).entries()) {
          const a = points[index]!;
          const span = Math.min(b.frame, offset) - a.frame;
          if (span > 0) distance += span * (a.rate + (b.rate - a.rate) * span / (b.frame - a.frame) / 2) / fps;
        }
        const at = (frame: number) => {
          const i = points.findIndex(p => p.frame >= frame);
          if (i <= 0) return (points[i] ?? points.at(-1)!).rate;
          const a = points[i - 1]!, b = points[i]!;
          return a.rate + (b.rate - a.rate) * (frame - a.frame) / (b.frame - a.frame);
        };
        d.sourceStartSeconds += distance;
        return updateStudioClip(d, { media: { ...profile.media, offset: profile.media.offset + offset / fps,
          parameters: { ...parameters, sourceStart: d.sourceStartSeconds, frames: length, points: [
            { frame: 0, rate: at(offset) },
            ...points.filter(p => p.frame > offset && p.frame < offset + length).map(p => ({ ...p, frame: p.frame - offset })),
            { frame: length, rate: at(offset + length) },
          ] } } });
      }
    }
    return updateStudioClip(d, {
      media: { ...profile.media, offset: Math.max(0, profile.media.offset + offset / fps) },
    });
  }
  if (profile.compound) {
    const compound = profile.compound.flatMap(({ id, data: child }) => {
      const start = Math.max(child.startFrame, offset);
      const end = Math.min(child.startFrame + child.durationInFrames, offset + length);
      if (end <= start) return [];
      const skip = start - child.startFrame;
      const clipped = cropped(child, skip, end - start, fps);
      return [{ id, data: {
        ...clipped,
        startFrame: start - offset,
        sourceStartSeconds: child.freeze || studioClip(child).media ? child.sourceStartSeconds : child.sourceStartSeconds + skip * child.speed / fps,
      } }];
    });
    return updateStudioClip(d, { compound });
  }
  if (profile.adjustment && profile.adjustment.fade > length)
    return updateStudioClip(d, { adjustment: { ...profile.adjustment, fade: length } });
  return d;
}
export function trimSegment(
  doc: VideoDocument,
  issueId: string,
  edge: "start" | "end",
  amount: number,
) {
  const item = doc.graph.issues.find((i) => i.id === issueId);
  if (!item) return doc;
  const d = nodeData<SegmentData>(item),
    profile = studioClip(d),
    fps = projectData(doc.graph).fps;
  let offset = 0,
    length = d.durationInFrames;
  if (edge === "end") {
    length = Math.max(1, d.durationInFrames + amount);
    if (profile.media && !d.freeze)
      length = Math.min(length, Math.max(1, Math.round((profile.media.frames / profile.media.fps - profile.media.offset) * fps)));
    else if (d.asset?.durationSeconds && !d.loop && !d.freeze)
      length = Math.min(
        length,
        Math.max(
          1,
          Math.round(
            ((d.asset.durationSeconds - d.sourceStartSeconds) * fps) / d.speed,
          ),
        ),
      );
  } else {
    offset = Math.max(-d.startFrame, Math.min(d.durationInFrames - 1, amount));
    if (profile.media) offset = Math.max(offset, -Math.floor(profile.media.offset * fps));
    else if (d.asset && !d.freeze && ["audio", "video"].includes(d.type))
      offset = Math.max(
        offset,
        -Math.floor((d.sourceStartSeconds * fps) / d.speed),
      );
    length = d.durationInFrames - offset;
  }
  const data = cropped(d, offset, length, fps);
  data.startFrame += offset;
  if (!profile.media && !d.freeze) data.sourceStartSeconds = Math.max(0, d.sourceStartSeconds + (offset / fps) * d.speed);
  return patchSegments(doc, [issueId], data);
}
export function moveClip(
  doc: VideoDocument,
  issueId: string,
  layerId: string,
  start: number,
) {
  const layer = doc.graph.issues.find((i) => i.id === layerId),
    item = doc.graph.issues.find((i) => i.id === issueId),
    oldParent = parentId(doc.graph, issueId),
    oldLayer = doc.graph.issues.find((i) => i.id === oldParent);
  if (
    !layer ||
    nodeData<LayerData>(layer).locked ||
    !item ||
    (oldLayer && nodeData<LayerData>(oldLayer).locked)
  )
    return doc;
  let next = clone(doc);
  const d = nodeData<SegmentData>(item);
  let target = Math.max(0, Math.round(start));
  if (oldLayer && nodeData<LayerData>(oldLayer).magnetic) {
    for (const clip of children(next.graph, oldLayer.id, VIDEO_KINDS.segment)) {
      const data = nodeData<SegmentData>(clip);
      if (
        clip.id !== issueId &&
        data.startFrame >= d.startFrame + d.durationInFrames
      )
        Object.assign(
          clip,
          setNodeData(clip, {
            ...data,
            startFrame: data.startFrame - d.durationInFrames,
          }),
        );
    }
    if (oldParent === layerId && target > d.startFrame)
      target = Math.max(0, target - d.durationInFrames);
  }
  if (nodeData<LayerData>(layer).magnetic)
    for (const clip of children(next.graph, layerId, VIDEO_KINDS.segment)) {
      const data = nodeData<SegmentData>(clip);
      if (clip.id !== issueId && data.startFrame >= target) {
        Object.assign(
          clip,
          setNodeData(clip, {
            ...data,
            startFrame: data.startFrame + d.durationInFrames,
          }),
        );
        ensureSceneDuration(
          next,
          layerId,
          data.startFrame + d.durationInFrames * 2,
        );
      }
    }
  next = moveSegment(next, issueId, layerId, target);
  ensureSceneDuration(next, layerId, target + d.durationInFrames);
  return next;
}
export function deleteSegments(
  doc: VideoDocument,
  ids: string[],
  ripple = false,
) {
  let next = doc;
  for (const issueId of ids) {
    const item = next.graph.issues.find((i) => i.id === issueId);
    if (!item) continue;
    const data = nodeData<SegmentData>(item),
      layer = parentId(next.graph, item.id)!,
      l = next.graph.issues.find((i) => i.id === layer);
    if (l && nodeData<LayerData>(l).locked) continue;
    next = removeNode(next, issueId);
    if (ripple || (l && nodeData<LayerData>(l).magnetic))
      for (const clip of children(next.graph, layer, VIDEO_KINDS.segment)) {
        const d = nodeData<SegmentData>(clip);
        if (d.startFrame >= data.startFrame + data.durationInFrames)
          Object.assign(
            clip,
            setNodeData(clip, {
              ...d,
              startFrame: d.startFrame - data.durationInFrames,
            }),
          );
      }
  }
  return next;
}
export function addScene(doc: VideoDocument) {
  const list = scenes(doc.graph),
    next = addNode(
      doc,
      VIDEO_KINDS.scene,
      defaultScene(
        `场景 ${list.length + 1}`,
        list.length,
        projectData(doc.graph).fps,
      ),
      doc.graph.rootIssueId,
    );
  return addNode(
    next.document,
    VIDEO_KINDS.layer,
    defaultLayer(),
    next.issue.id,
  );
}
export function addLayer(doc: VideoDocument, sceneId: string | null) {
  return addNode(
    doc,
    VIDEO_KINDS.layer,
    defaultLayer(
      sceneId ? "画面图层" : "全片音轨 / 叠加",
      doc.graph.issues.filter((i) => i.kind === VIDEO_KINDS.layer).length,
    ),
    sceneId ?? doc.graph.rootIssueId,
  );
}
export function detachAudio(doc: VideoDocument, issueId: string) {
  const item = doc.graph.issues.find((i) => i.id === issueId);
  if (!item) return doc;
  const data = clone(nodeData<SegmentData>(item));
  if (data.type !== "video" || !data.asset) return doc;
  let next = patchSegments(doc, [issueId], { volume: 0 });
  const layer = addLayer(
    next,
    parentId(next.graph, parentId(next.graph, issueId)!) ?? null,
  );
  data.type = "audio";
  data.name += " · 音轨";
  return insertSegment(layer.document, layer.issue.id, data).document;
}
export function addKeyframe(
  doc: VideoDocument,
  issueId: string,
  property: string,
  frame: number,
  ease: SegmentData["enter"]["ease"] = "smooth",
) {
  const item = doc.graph.issues.find((i) => i.id === issueId);
  if (!item) return doc;
  const d = clone(nodeData<SegmentData>(item)),
    parts = property.split(".");
  let value: any = d;
  for (const key of parts) value = value[key];
  const keyId =
    Object.values(d.keyframes[property] ?? {}).find((k) => k.frame === frame)
      ?.id ?? id();
  d.keyframes[property] = {
    ...d.keyframes[property],
    [keyId]: {
      id: keyId,
      frame: Math.max(0, Math.min(d.durationInFrames - 1, frame)),
      value,
      ease,
    },
  };
  return updateNode(doc, issueId, { keyframes: d.keyframes });
}
