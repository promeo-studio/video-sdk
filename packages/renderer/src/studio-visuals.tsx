import React, { useId } from "react";
import {
  studioClip, type AssetResolver, type SegmentData, type StudioEffect, type StudioGrade, type StudioMask,
} from "@prompthon/promeo-contracts";
import { clamp, keyframeValue } from "./motion.js";

export function effectFilter(effects: StudioEffect[] = [], strength = 1) {
  return effects.filter((effect) => effect.enabled).flatMap(({ kind, amount }) => {
    const n = amount * strength;
    switch (kind) {
      case "brightness": return `brightness(${Math.max(0, 1 + n / 100)})`;
      case "contrast": return `contrast(${Math.max(0, 1 + n / 100)})`;
      case "saturation": return `saturate(${Math.max(0, 1 + n / 100)})`;
      case "grayscale": return `grayscale(${clamp(n / 100)})`;
      case "temperature": return n >= 0
        ? `sepia(${clamp(n / 175)}) saturate(${1 + n / 240})`
        : `sepia(${clamp(-n / 175)}) hue-rotate(${-n * 1.8}deg)`;
      case "blur": return `blur(${Math.max(0, n / 4)}px)`;
      case "sepia": return `sepia(${clamp(n / 100)})`;
      case "hue": return `hue-rotate(${n * 1.8}deg)`;
      case "invert": return `invert(${clamp(n / 100)})`;
      case "glow": return `drop-shadow(0 0 ${Math.abs(n) / 4}px #ffffffaa)`;
      case "glitch": return `drop-shadow(${n / 8}px 0 #ff225588) drop-shadow(${-n / 8}px 0 #33bbff88)`;
      case "distort": return `contrast(${1 + Math.abs(n) / 50}) saturate(${1 + Math.abs(n) / 65})`;
      default: return [];
    }
  }).join(" ");
}

const maskPath = {
  rectangle: '<rect x="20" y="20" width="60" height="60" rx="4"/>',
  ellipse: '<ellipse cx="50" cy="50" rx="32" ry="32"/>',
  line: '<path d="M-300 -300H50V400H-300Z"/>',
  band: '<rect x="-300" y="33" width="700" height="34"/>',
  heart: '<path d="M50 82 C40 71 14 55 14 34 C14 17 36 12 50 31 C64 12 86 17 86 34 C86 55 60 71 50 82Z"/>',
  star: '<path d="M50 12 60 37 88 39 67 58 74 86 50 71 26 86 33 58 12 39 40 37Z"/>',
} satisfies Record<StudioMask["shape"], string>;

function maskLayer(m: StudioMask) {
  const transform = `translate(${m.x} ${m.y}) rotate(${m.rotation}) scale(${m.size / 100}) translate(-50 -50)`;
  const shape = `<g fill="${m.invert ? "black" : "white"}" filter="url(#blur)"><g transform="${transform}">${maskPath[m.shape]}</g></g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><filter id="blur" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="${m.feather / 6}"/></filter><mask id="alpha" style="mask-type:luminance"><rect width="100" height="100" fill="${m.invert ? "white" : "black"}"/>${shape}</mask></defs><rect width="100" height="100" fill="white" mask="url(#alpha)"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export function animatedStudio(d: SegmentData, frame: number) {
  const p = studioClip(d);
  const value = (property: string, fallback: number) =>
    Number(keyframeValue(d.keyframes[property] ?? {}, frame, fallback));
  return {
    ...p,
    effects: p.effects?.map((e) => ({ ...e, amount: value(`studio.effect.${e.id}`, e.amount) })),
    masks: p.masks?.map((m) => ({
      ...m, x: value(`studio.mask.${m.id}.x`, m.x), y: value(`studio.mask.${m.id}.y`, m.y),
      size: value(`studio.mask.${m.id}.size`, m.size), rotation: value(`studio.mask.${m.id}.rotation`, m.rotation),
      feather: value(`studio.mask.${m.id}.feather`, m.feather),
    })),
  };
}

export function studioVisuals(d: SegmentData, frame: number, fps: number) {
  const p = animatedStudio(d, frame);
  const pulse = Math.sin((frame / fps) * 2 * Math.PI);
  const shake = p.effects?.filter((e) => e.kind === "shake" && e.enabled)
    .reduce((sum, e) => sum + e.amount / 5, 0) ?? 0;
  const bend = p.effects?.filter((e) => e.kind === "distort" && e.enabled)
    .reduce((sum, e) => sum + e.amount / 12, 0) ?? 0;
  const mask = p.masks?.length ? p.masks.map(maskLayer).join(",") : undefined;
  const transform = [
    p.flipX || p.flipY ? `scale(${p.flipX ? -1 : 1}, ${p.flipY ? -1 : 1})` : "",
    p.loopMotion === "pulse" ? `scale(${1 + pulse * 0.075})` : "",
    p.loopMotion === "float" ? `translateY(${pulse * 12}px)` : "",
    p.loopMotion === "spin" ? `rotate(${frame * 90 / fps}deg)` : "",
    shake ? `translate(${Math.sin(frame * 2.73) * shake}px,${Math.cos(frame * 3.17) * shake}px)` : "",
    bend ? `skewX(${Math.sin(frame / 7) * bend}deg)` : "",
  ].filter(Boolean).join(" ");
  const vignette = (p.effects?.filter((e) => e.kind === "vignette" && e.enabled)
    .reduce((sum, e) => sum + e.amount, 0) ?? 0) / 100;
  return {
    transform,
    filter: effectFilter(p.effects),
    style: {
      mixBlendMode: p.blend,
      maskImage: mask,
      maskSize: mask ? "100% 100%" : undefined,
      maskComposite: mask ? "intersect" : undefined,
      textShadow: p.textShadow ? `0 2px ${p.textShadow}px #000b` : undefined,
    } satisfies React.CSSProperties,
    vignette: vignette > 0 ? `radial-gradient(ellipse at center, transparent 25%, rgba(0,0,0,${clamp(vignette)}))` : undefined,
  };
}

export function RichText({ data }: { data: SegmentData }) {
  const runs = studioClip(data).runs ?? [];
  let offset = 0;
  const parts = runs.map((run) => {
    const preceding = data.text.slice(offset, run.start);
    offset = run.end;
    return <React.Fragment key={run.start}>{preceding}<span style={{
      color: run.color, fontSize: run.size, fontWeight: run.bold ? "bold" : undefined,
      fontStyle: run.italic ? "italic" : undefined, textDecoration: run.underline ? "underline" : undefined,
    }}>{data.text.slice(run.start, run.end)}</span></React.Fragment>;
  });
  return <>{parts}{data.text.slice(offset)}</>;
}

export function StudioBackdrop({ data, resolveAsset, fps }: {
  data: SegmentData;
  resolveAsset: AssetResolver;
  fps: number;
}) {
  const p = studioClip(data).backdrop;
  if (!p) return null;
  const profile = studioClip(data);
  const image = p.kind === "image" ? data.rendererAssets?.backdrop : (profile.media && data.rendererAssets?.processed) || data.asset;
  const url = image ? resolveAsset(image) : "";
  const imageStyle: React.CSSProperties = {
    width: "100%", height: "100%", objectFit: "cover",
    filter: p.kind === "blur" ? "blur(28px)" : undefined,
    transform: p.kind === "blur" ? "scale(1.09)" : undefined,
  };
  return <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: p.color }}>
    {p.kind !== "color" && url && (image?.mimeType.startsWith("video/")
      ? <BackdropVideo src={url} data={data} fps={fps} style={imageStyle} />
      : <BackdropImage src={url} style={imageStyle} />)}
  </div>;
}

// Remotion tracks these media elements during an export just like their foreground clip.
import { Freeze, Img, Loop, Video } from "remotion";
function BackdropImage({src, style}: {src: string; style: React.CSSProperties}) {
  return <Img src={src} style={style} />;
}
function BackdropVideo({src, data, fps, style}: {
  src: string; data: SegmentData; fps: number; style: React.CSSProperties;
}) {
  const media = studioClip(data).media;
  const start = media ? media.offset : data.sourceStartSeconds;
  const rate = media ? 1 : data.speed;
  const video = <Video src={src} muted startFrom={Math.round(start * fps)} playbackRate={rate} style={style} />;
  if (data.freeze) return <Freeze frame={0}>{video}</Freeze>;
  if (data.loop && data.asset?.durationSeconds)
    return <Loop durationInFrames={Math.max(1, Math.round((data.asset.durationSeconds - start) * fps / rate))}>{video}</Loop>;
  return video;
}

const rgb = (hex: string) => {
  const raw = hex.slice(1);
  const s = raw.length === 3 ? [...raw].map(c => c + c).join("") : raw.slice(0,6);
  return [0,2,4].map(i => parseInt(s.slice(i, i + 2), 16));
};
export function GradeFilter({ grade, id, strength = 1 }: { grade: StudioGrade; id: string; strength?: number }) {
  const tones = [rgb(grade.shadows), rgb(grade.midtones), rgb(grade.highlights)];
  const values = (channel: number) => Array.from({ length: 33 }, (_, i) => {
    const x = i / 32;
    const a = Math.min(3, Math.floor(x * 4));
    const mix = x * 4 - a;
    const y = grade.curve[a]! * (1 - mix) + grade.curve[a + 1]! * mix;
    const weights = [(1 - x) ** 2, 4 * x * (1 - x), x ** 2];
    const color = tones.reduce((delta, tone, j) => delta + weights[j]! * (tone[channel]! - 128) / 255 * 0.6, 0);
    return clamp(x + (y - x + color) * strength).toFixed(5);
  }).join(" ");
  return <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
    <defs><filter id={id} colorInterpolationFilters="sRGB">
      <feComponentTransfer><feFuncR type="table" tableValues={values(0)} />
        <feFuncG type="table" tableValues={values(1)} /><feFuncB type="table" tableValues={values(2)} />
      </feComponentTransfer>
    </filter></defs>
  </svg>;
}

export function StudioShape({ data }: { data: SegmentData }) {
  const graphic = studioClip(data).shape!;
  const id = useId();
  const count = graphic.kind === "star" ? graphic.points * 2 : graphic.points;
  const points = Array.from({ length: count }, (_, i) => {
    const angle = (graphic.angle - 90 + i * 360 / count) * Math.PI / 180;
    const radius = graphic.kind === "star" && i % 2 ? graphic.inner * 46 : 46;
    return `${50 + Math.cos(angle) * radius},${50 + Math.sin(angle) * radius}`;
  }).join(" ");
  return <svg viewBox="0 0 100 100" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">
    {graphic.secondColor && <defs><linearGradient id={id} x2="100%" y2="100%"><stop stopColor={data.color} />
      <stop offset="100%" stopColor={graphic.secondColor} /></linearGradient></defs>}
    <polygon points={points} fill={graphic.secondColor ? `url(#${id})` : data.color}
      stroke={data.stroke} strokeWidth={data.strokeWidth} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
  </svg>;
}
