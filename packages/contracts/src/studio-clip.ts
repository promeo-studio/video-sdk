import type { Json, RendererRef, SegmentData } from "./types.js";

export const STUDIO_RENDERER: Readonly<RendererRef> = Object.freeze({
  id: "prompthon.studio",
  version: "1.0.0",
});
export const STUDIO_RENDERER_KEY = "prompthon.studio@1.0.0";

export const effectKinds = [
  "brightness", "contrast", "saturation", "grayscale", "temperature",
  "blur", "sepia", "hue", "invert", "glow", "glitch", "shake", "distort", "vignette",
] as const;
export const maskShapes = ["rectangle", "ellipse", "line", "band", "heart", "star"] as const;
export const blendModes = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "difference"] as const;
export const clipTransitionKinds = ["dissolve", "black", "white", "slide", "wipe", "zoom", "blur"] as const;
export const loopKinds = ["pulse", "float", "spin"] as const;

export interface StudioEffect {
  id: string;
  kind: typeof effectKinds[number];
  amount: number;
  enabled: boolean;
}
export interface StudioMask {
  id: string;
  shape: typeof maskShapes[number];
  x: number;
  y: number;
  size: number;
  rotation: number;
  feather: number;
  invert: boolean;
}
export interface TextRun {
  /** UTF-16 offsets, matching browser selectionStart and selectionEnd. */
  start: number;
  end: number;
  color?: string;
  size?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}
export interface StudioGrade {
  shadows: string;
  midtones: string;
  highlights: string;
  curve: [number, number, number, number, number];
}
export interface RatePoint { frame: number; rate: number }
export interface StudioClip {
  grade?: StudioGrade;
  shape?: { kind: "polygon" | "star"; points: number; inner: number; secondColor?: string; angle: number };
  flipX?: boolean;
  flipY?: boolean;
  blend?: typeof blendModes[number];
  loopMotion?: typeof loopKinds[number];
  backdrop?: { kind: "color" | "blur" | "image"; color?: string };
  effects?: StudioEffect[];
  masks?: StudioMask[];
  runs?: TextRun[];
  textShadow?: number;
  adjustment?: { strength: number; fade: number };
  transition?: { from: string; to: string; kind: typeof clipTransitionKinds[number] };
  compound?: { id: string; data: SegmentData }[];
  detachedFrom?: string;
  detachedVolume?: number;
  gainBeforeMute?: number;
  media?: {
    /** Managed processed media lives at rendererAssets.processed. */
    offset: number;
    frames: number;
    fps: number;
    recipe: string;
    parameters: Record<string, Json>;
  };
}

export function isStudioRenderer(ref: RendererRef) {
  return ref.id === STUDIO_RENDERER.id && ref.version === STUDIO_RENDERER.version;
}

export function studioClip(data: SegmentData): StudioClip {
  return isStudioRenderer(data.renderer) ? (data.props.studio as unknown as StudioClip ?? {}) : {};
}

export function supportsStudioClip(data: SegmentData) {
  return isStudioRenderer(data.renderer) ||
    (data.renderer.id === "prompthon.standard" && data.renderer.version === "0.1.0");
}

export function updateStudioClip(data: SegmentData, patch: Partial<StudioClip>): SegmentData {
  if (!supportsStudioClip(data)) throw new Error("This clip uses a custom renderer.");
  const next = { ...studioClip(data), ...patch };
  for (const [key, value] of Object.entries(next)) {
    if (value === undefined) delete next[key as keyof StudioClip];
  }
  if (Object.keys(next).length === 0) {
    const { studio: _studio, ...props } = data.props;
    return { ...data, renderer: { id: "prompthon.standard", version: "0.1.0" }, props };
  }
  return { ...data, renderer: { ...STUDIO_RENDERER }, props: { ...data.props, studio: next as unknown as Json } };
}

const finite = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const name = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 240;
const hex = (v: unknown) => typeof v === "string" && /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v);

export function validStudioClip(data: SegmentData, validateChild: (child: SegmentData) => void) {
  if (!isStudioRenderer(data.renderer)) return true;
  const p = studioClip(data);
  if (!data.props.studio || typeof p !== "object" || Array.isArray(p)) return false;
  if (p.grade && (!hex(p.grade.shadows) || !hex(p.grade.midtones) || !hex(p.grade.highlights) ||
      !Array.isArray(p.grade.curve) || p.grade.curve.length !== 5 || p.grade.curve.some(v => !finite(v, 0, 1)))) return false;
  if (p.shape && (data.type !== "shape" || !["polygon", "star"].includes(p.shape.kind) ||
      !Number.isSafeInteger(p.shape.points) || !finite(p.shape.points, 3, 16) ||
      !finite(p.shape.inner, 0.1, 1) || !finite(p.shape.angle, -360, 360) ||
      p.shape.secondColor !== undefined && !hex(p.shape.secondColor))) return false;
  if ([p.flipX, p.flipY].some((v) => v !== undefined && typeof v !== "boolean")) return false;
  if (p.blend !== undefined && !blendModes.includes(p.blend)) return false;
  if (p.loopMotion !== undefined && !loopKinds.includes(p.loopMotion)) return false;
  if (p.textShadow !== undefined && !finite(p.textShadow, 0, 50)) return false;
  if (p.backdrop && !(
    (p.backdrop.kind === "color" && hex(p.backdrop.color)) ||
    (p.backdrop.kind === "blur" && !!data.asset && ["image", "video"].includes(data.type)) ||
    (p.backdrop.kind === "image" && data.rendererAssets?.backdrop?.mimeType.startsWith("image/"))
  )) return false;
  if (p.adjustment && (data.type !== "custom" || !finite(p.adjustment.strength, 0, 1) ||
      !finite(p.adjustment.fade, 0, data.durationInFrames))) return false;
  if (p.transition && (data.type !== "custom" || !name(p.transition.from) || !name(p.transition.to) ||
      p.transition.from === p.transition.to || !clipTransitionKinds.includes(p.transition.kind))) return false;
  if (p.detachedFrom !== undefined && !name(p.detachedFrom)) return false;
  if (p.detachedVolume !== undefined && !finite(p.detachedVolume, 0, 8)) return false;
  if (p.gainBeforeMute !== undefined && !finite(p.gainBeforeMute, 0, 8)) return false;
  if (p.effects !== undefined && (!Array.isArray(p.effects) || p.effects.length > 32 ||
      p.effects.some((e) => !e || !name(e.id) || !effectKinds.includes(e.kind) ||
        typeof e.enabled !== "boolean" || !finite(e.amount, -200, 200)) ||
      new Set(p.effects.map((e) => e.id)).size !== p.effects.length)) return false;
  if (p.masks !== undefined && (!Array.isArray(p.masks) || p.masks.length > 12 ||
      p.masks.some((m) => !m || !name(m.id) || !maskShapes.includes(m.shape) ||
        !finite(m.x, -100, 200) || !finite(m.y, -100, 200) ||
        !finite(m.size, 1, 300) || !finite(m.rotation, -360, 360) ||
        !finite(m.feather, 0, 100) || typeof m.invert !== "boolean") ||
      new Set(p.masks.map((m) => m.id)).size !== p.masks.length)) return false;
  if (p.runs !== undefined) {
    if (!Array.isArray(p.runs) || p.runs.length > 256 || data.type !== "text") return false;
    let end = 0;
    for (const r of p.runs) {
      if (!r || !Number.isInteger(r.start) || !Number.isInteger(r.end) ||
          r.start < end || r.start >= r.end || r.end > data.text.length ||
          (r.color !== undefined && !hex(r.color)) ||
          (r.size !== undefined && !finite(r.size, 1, 10000)) ||
          [r.bold, r.italic, r.underline].some((v) => v !== undefined && typeof v !== "boolean")) return false;
      end = r.end;
    }
  }
  if (p.media && (!["audio", "video", "image"].includes(data.type) || !data.asset ||
      !data.rendererAssets?.processed || !finite(p.media.offset, 0, 86400) ||
      !Number.isSafeInteger(p.media.frames) || p.media.frames < 1 ||
      !finite(p.media.fps, 1, 120) || !name(p.media.recipe) || !p.media.parameters ||
      typeof p.media.parameters !== "object" || Array.isArray(p.media.parameters))) return false;
  if (p.media?.recipe === "retime") {
    const pts = p.media.parameters.points;
    if (!Array.isArray(pts) || pts.length < 2 || pts.length > 12) return false;
    let previous = -1;
    for (const point of pts as unknown as RatePoint[]) {
      if (!point || !Number.isSafeInteger(point.frame) || point.frame <= previous || !finite(point.rate, 0.25, 4))
        return false;
      previous = point.frame;
    }
  }
  if (p.compound !== undefined) {
    if (data.type !== "custom" || !Array.isArray(p.compound) || p.compound.length > 64) return false;
    const ids = new Set<string>();
    const assets = Object.values(data.rendererAssets ?? {});
    for (const child of p.compound) {
      if (!child?.data || !name(child.id) || ids.has(child.id) || !supportsStudioClip(child.data) ||
          child.data.startFrame + child.data.durationInFrames > data.durationInFrames) return false;
      ids.add(child.id);
      const childProfile = studioClip(child.data);
      if (childProfile.compound || childProfile.adjustment || childProfile.transition ||
          childProfile.detachedFrom || childProfile.detachedVolume !== undefined) return false;
      validateChild(child.data);
      for (const a of [child.data.asset, child.data.fontAsset, ...Object.values(child.data.rendererAssets ?? {}), ...Object.values(child.data.sourceFiles ?? {})]) {
        if (a && !assets.some((item) => item.id === a.id && item.version === a.version && item.sha256 === a.sha256)) return false;
      }
    }
  }
  return true;
}
