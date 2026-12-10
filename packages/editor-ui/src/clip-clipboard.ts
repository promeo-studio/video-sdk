import { clone, id, segments, studioClip, updateStudioClip, type AssetRef, type SegmentData, type VideoDocument } from "@prompthon/promeo-contracts";

interface Clipboard {
  scope: string;
  projectId: string;
  fps: number;
  clips: { data: SegmentData; at: number; layer: string; oldId: string }[];
  resolve: (asset: AssetRef) => Promise<string>;
}
const clipboards = new Map<string, Clipboard>();

export function copyClips(document: VideoDocument, ids: string[], scope: string, fps: number, resolve: Clipboard["resolve"]) {
  const selection = new Set(ids);
  const clips = segments(document.graph).filter(c => selection.has(c.issue.id) && !studioClip(c.data).transition);
  if (!clips.length) return false;
  const anchor = Math.min(...clips.map(c => c.startFrame));
  clipboards.set(scope, {
    projectId: document.projectId, fps, scope, resolve,
    clips: clips.map(c => ({ data: clone(c.data), at: c.startFrame - anchor, layer: c.layer.id, oldId: c.issue.id })),
  });
  if (clipboards.size > 12) clipboards.delete(clipboards.keys().next().value!);
  return true;
}

const key = (a: AssetRef) => `${a.id}@${a.version}`;
const isRef = (a: any): a is AssetRef => a && typeof a.id === "string" && typeof a.name === "string" &&
  typeof a.mimeType === "string" && typeof a.sha256 === "string" && typeof a.version === "string" && typeof a.size === "number";

export async function pasteClips(scope: string, project: string, fps: number,
    importFile: (file: File, category?: string) => Promise<AssetRef>) {
  const clipboard = clipboards.get(scope);
  if (!clipboard) throw new Error("Copy clips in this workspace first.");
  const same = project === clipboard.projectId;
  const refs = new Map<string, AssetRef>();
  const groupIds = new Map<string, string>();
  const mapAssets = async (value: any): Promise<any> => {
    if (value === null || typeof value !== "object" || same) return value;
    if (isRef(value)) {
      const prior = refs.get(key(value));
      if (prior) return prior;
      const source = await clipboard.resolve(value);
      const response = await fetch(source, { credentials: new URL(source, location.href).origin === location.origin ? "include" : "omit" });
      if (!response.ok) throw new Error(`Could not copy ${value.name}.`);
      const uploaded = await importFile(new File([await response.blob()], value.name, { type: value.mimeType }), value.category);
      if (uploaded.size !== value.size || uploaded.sha256 !== value.sha256) throw new Error(`The copied asset differs from ${value.name}.`);
      refs.set(key(value), uploaded);
      return uploaded;
    }
    const result = Array.isArray(value) ? [] : {};
    for (const [name, item] of Object.entries(value)) Object.defineProperty(result, name, { writable: true, enumerable: true, configurable: true, value: await mapAssets(item) });
    return result;
  };
  const ratio = fps / clipboard.fps;
  const scale = (f: number) => Math.round(f * ratio);
  const time = (data: SegmentData): SegmentData => {
    const frames = Math.max(1, scale(data.durationInFrames));
    const profile = studioClip(data);
    const next = {
      ...data, startFrame: scale(data.startFrame), durationInFrames: frames,
      fadeInFrames: Math.min(frames, scale(data.fadeInFrames)), fadeOutFrames: Math.min(frames, scale(data.fadeOutFrames)),
      cues: Object.fromEntries(Object.entries(data.cues).map(([name, c]) => {
        const startFrame = Math.min(frames - 1, scale(c.startFrame));
        const endFrame = Math.max(startFrame + 1, Math.min(frames, scale(c.endFrame)));
        const words = Object.fromEntries(Object.entries(c.words ?? {}).map(([k, w]) => {
          const a = Math.max(startFrame, Math.min(endFrame - 1, scale(w.startFrame)));
          return [k, { ...w, startFrame: a, endFrame: Math.max(a + 1, Math.min(endFrame, scale(w.endFrame))) }];
        }));
        return [name, { ...c, startFrame, endFrame, words }];
      })),
      keyframes: Object.fromEntries(Object.entries(data.keyframes).map(([name, keys]) => {
        const byFrame = new Map(Object.values(keys).map(k => [scale(k.frame), { ...k, frame: scale(k.frame) }]));
        return [name, Object.fromEntries([...byFrame.values()].map(k => [k.id, k]))];
      })),
      enter: { ...data.enter, durationInFrames: scale(data.enter.durationInFrames), delayInFrames: scale(data.enter.delayInFrames) },
      exit: { ...data.exit, durationInFrames: scale(data.exit.durationInFrames), delayInFrames: scale(data.exit.delayInFrames) },
    };
    if (data.groupId) {
      const group = groupIds.get(data.groupId) ?? id();
      groupIds.set(data.groupId, group);
      next.groupId = group;
    }
    if (profile.compound) return updateStudioClip(next, { compound: profile.compound.map(c => ({ id: id(), data: time(c.data) })) });
    if (profile.detachedFrom || profile.detachedVolume !== undefined) return updateStudioClip(next, { detachedFrom: undefined, detachedVolume: undefined });
    if (profile.adjustment) return updateStudioClip(next, { adjustment: { ...profile.adjustment, fade: Math.min(frames, scale(profile.adjustment.fade)) } });
    return next;
  };
  const result = [];
  for (const clip of clipboard.clips) {
    const data = time(await mapAssets(clip.data));
    result.push({ data, frame: scale(clip.at), layer: same ? clip.layer : undefined });
  }
  return result;
}
