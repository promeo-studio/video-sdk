import React, { useEffect, useMemo, useState } from "react";
import { studioClip, type AssetRef, type SegmentPlacement } from "@prompthon/promeo-contracts";
import { keyframeValue } from "@prompthon/promeo-renderer";
import { useI18n } from "./i18n.js";

type Peaks = { channels: [Float32Array, Float32Array]; duration: number };
const cache = new Map<string, Promise<Peaks | null>>();
const keys = (asset: AssetRef) => `${asset.id}@${asset.version}`;

export function stereoPeaks(asset: AssetRef, scope: string, resolve: (asset: AssetRef) => Promise<string>) {
  const key = `${scope}:${keys(asset)}:${asset.sha256}`;
  let value = cache.get(key);
  if (value) return value;
  value = (async () => {
    if (asset.size > 36 * 1024 * 1024) return null;
    const url = await resolve(asset);
    const response = await fetch(url, { signal: AbortSignal.timeout(12000), credentials: new URL(url, location.href).origin === location.origin ? "include" : "omit" });
    if (!response.ok) return null;
    const audio = new AudioContext();
    try {
      const bytes = await response.arrayBuffer();
      const decoded = await audio.decodeAudioData(bytes);
      const size = Math.max(1, Math.min(4000, Math.ceil(decoded.duration * 20)));
      const sample = (channel: number) => {
        const raw = decoded.getChannelData(Math.min(decoded.numberOfChannels - 1, channel));
        const result = new Float32Array(size);
        for (let bin = 0; bin < size; bin++) {
          const first = Math.floor(bin * raw.length / size);
          const end = Math.floor((bin + 1) * raw.length / size);
          const step = Math.max(1, Math.floor((end - first) / 1500));
          for (let i = first; i < end; i += step) result[bin] = Math.max(result[bin]!, Math.abs(raw[i]!));
        }
        return result;
      };
      return { channels: [sample(0), sample(1)] as Peaks["channels"], duration: decoded.duration };
    } finally { void audio.close().catch(() => {}); }
  })().catch(() => null);
  if (cache.size >= 32) cache.delete(cache.keys().next().value!);
  cache.set(key, value);
  return value;
}
export function clearAudioPeaks() { cache.clear(); }

export const clipAsset = (c: SegmentPlacement) => (studioClip(c.data).media && c.data.rendererAssets?.processed) || c.data.asset;

export function AudioMeters({ clips, frame, fps, scope, resolve }: {
  clips: SegmentPlacement[]; frame: number; fps: number; scope: string; resolve: (asset: AssetRef) => Promise<string>;
}) {
  const { t } = useI18n();
  const [playable, setPlayable] = useState<Record<string, Peaks>>({});
  const candidates = useMemo(() => clips.filter(c => (c.data.type === "audio" || c.data.type === "video") &&
    c.layerData.visible && !c.layerData.muted && !c.data.freeze && c.data.volume !== 0 && !!clipAsset(c)), [clips]);
  const active = candidates.filter(c => c.startFrame <= frame && c.endFrame > frame);
  const needed = [...new Map(active.map(c => [keys(clipAsset(c)!), clipAsset(c)!])).values()].slice(0, 4);
  const signature = needed.map(keys).join(",");
  useEffect(() => {
    let live = true;
    void Promise.all(needed.map(async a => [keys(a), await stereoPeaks(a, scope, resolve)] as const)).then(values => {
      if (!live) return;
      setPlayable(Object.fromEntries(values.filter((v): v is readonly [string, Peaks] => !!v[1])));
    });
    return () => { live = false; };
  }, [scope, signature, resolve]);
  const power = [0, 0];
  for (const c of active) {
    const values = playable[keys(clipAsset(c)!)];
    if (!values) continue;
    const f = frame - c.startFrame, d = c.data, p = studioClip(d);
    const source = p.media ? p.media.offset + f / fps : d.sourceStartSeconds + f / fps * d.speed;
    const offset = d.loop ? source % values.duration : source;
    const gain = Number(keyframeValue(d.keyframes.volume ?? {}, f, d.volume));
    const fade = Math.min(1, d.fadeInFrames ? f / d.fadeInFrames : 1, d.fadeOutFrames ? (d.durationInFrames - f) / d.fadeOutFrames : 1);
    for (const [i, bins] of values.channels.entries()) {
      const at = Math.min(bins.length - 1, Math.max(0, Math.floor(offset / values.duration * bins.length)));
      power[i] = (power[i] ?? 0) + (bins[at]! * gain * fade) ** 2;
    }
  }
  const level = (power: number) => Math.min(0, Math.max(-60, 10 * Math.log10(Math.max(power, 0.000001))));
  return <div className="vs-meters" aria-label={t("Estimated audio levels")}>
    {power.map((p, index) => <div className="vs-meter" role="meter" aria-label={t(index ? "Right audio meter" : "Left audio meter")}
      aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(level(p))} key={index}>
      <i style={{ height: `${(level(p) + 60) * 100 / 60}%` }} /><small>{index ? "R" : "L"}</small>
    </div>)}
  </div>;
}
