import type {
  Ease,
  Keyframe,
  SegmentData,
  Transition,
} from "@prompthon/promeo-contracts";
export const clamp = (n: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, n));
export function ease(t: number, kind: Ease = "linear", bezier?: number[]) {
  t = clamp(t);
  if (bezier) {
    const [a, b, c, d] = bezier as [number, number, number, number];
    let low = 0,
      high = 1,
      u = t;
    for (let i = 0; i < 18; i++) {
      u = (low + high) / 2;
      const x = 3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u * u * c + u ** 3;
      if (x < t) low = u;
      else high = u;
    }
    return 3 * (1 - u) ** 2 * u * b + 3 * (1 - u) * u * u * d + u ** 3;
  }
  if (kind === "hold") return t < 1 ? 0 : 1;
  if (kind === "smooth") return t * t * (3 - 2 * t);
  if (kind === "in") return t * t * t;
  if (kind === "out") return 1 - (1 - t) ** 3;
  if (kind === "back")
    return 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;
  if (kind === "spring")
    return t === 1 ? 1 : 1 - Math.exp(-7 * t) * Math.cos(12 * t);
  if (kind === "whip") return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  return t;
}
function color(value: string) {
  const s = value.replace("#", "");
  if (!/^(?:[a-f\d]{3}|[a-f\d]{6}|[a-f\d]{8})$/i.test(s)) return null;
  const hex = s.length === 3 ? [...s].map((x) => x + x).join("") : s;
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
export function keyframeValue(
  frames: Record<string, Keyframe>,
  frame: number,
  fallback: number | string,
) {
  const keys = Object.values(frames).sort((a, b) => a.frame - b.frame);
  if (!keys.length) return fallback;
  if (frame <= keys[0]!.frame) return keys[0]!.value;
  const end = keys.findIndex((k) => k.frame > frame);
  if (end < 0) return keys.at(-1)!.value;
  const a = keys[end - 1]!,
    b = keys[end]!,
    t = ease((frame - a.frame) / (b.frame - a.frame), a.ease, a.bezier);
  if (typeof a.value === "number" && typeof b.value === "number")
    return a.value + (b.value - a.value) * t;
  if (typeof a.value === "string" && typeof b.value === "string") {
    const x = color(a.value),
      y = color(b.value);
    if (x && y)
      return `rgb(${x.map((n, i) => Math.round(n + (y[i]! - n) * t)).join(",")})`;
  }
  return a.value;
}
export function animated(data: SegmentData, frame: number): SegmentData {
  if (!Object.keys(data.keyframes).length) return { ...data };
  const d = structuredClone(data) as SegmentData;
  for (const [path, keys] of Object.entries(data.keyframes)) {
    const parts = path.split(".");
    if (
      parts.some((p) => ["__proto__", "constructor", "prototype"].includes(p))
    )
      continue;
    let object: any = d;
    for (const part of parts.slice(0, -1)) {
      object = object?.[part];
      if (!object) break;
    }
    const key = parts.at(-1)!;
    if (object && ["number", "string"].includes(typeof object[key]))
      object[key] = keyframeValue(keys, frame, object[key]);
  }
  return d;
}
export function animationStyle(d: SegmentData, frame: number) {
  let opacity = d.opacity,
    transform = "",
    clipPath = "";
  for (const [a, isExit] of [
    [d.enter, false],
    [d.exit, true],
  ] as const) {
    if (a.type === "none") continue;
    const f = isExit ? d.durationInFrames - frame - 1 : frame;
    const t = ease(
      (f - a.delayInFrames) / Math.max(1, a.durationInFrames),
      a.ease,
    );
    if (a.type === "fade") opacity *= clamp(t);
    if (a.type === "slide-up") {
      opacity *= clamp(t);
      transform += ` translateY(${(1 - t) * 90}px)`;
    }
    if (a.type === "slide-left") {
      opacity *= clamp(t);
      transform += ` translateX(${(t - 1) * 180}px)`;
    }
    if (a.type === "scale" || a.type === "bounce") {
      opacity *= clamp(t * 3);
      transform += ` scale(${a.type === "bounce" ? 1 - Math.exp(-6 * clamp(t)) * Math.cos(clamp(t) * 10) : 0.5 + t * 0.5})`;
    }
    if (a.type === "rotate") {
      opacity *= clamp(t);
      transform += ` rotate(${(1 - t) * -35}deg) scale(${0.4 + t * 0.6})`;
    }
    if (a.type === "wipe" && t < 1)
      clipPath = `inset(0 ${(1 - clamp(t)) * 100}% 0 0)`;
  }
  return { opacity: clamp(opacity), transform, clipPath };
}
export function transitionStyle(t: Transition, progress: number) {
  const p = clamp(progress),
    left = t.direction === "right" ? 1 : -1,
    vertical = t.direction === "up" || t.direction === "down";
  switch (t.type) {
    case "fade":
      return { opacity: p };
    case "slide":
      return {
        transform: `translate${vertical ? "Y" : "X"}(${(1 - p) * 100 * (t.direction === "down" ? 1 : left)}%)`,
      };
    case "wipe":
      return { clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` };
    case "iris":
      return { clipPath: `circle(${p * 150}% at 50% 50%)` };
    case "flip":
      return {
        transform: `perspective(1200px) rotateY(${(1 - p) * 90}deg)`,
        opacity: p,
      };
    case "zoom":
      return { transform: `scale(${1 + (1 - p) * 0.4})`, opacity: p };
    case "blur":
      return { filter: `blur(${(1 - p) * 40}px)`, opacity: p };
    default:
      return {};
  }
}
