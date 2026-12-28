import type { CompletionRequirement, PanelLayout, SceneSheet } from "./sheet.js";
import type { CapturePolicy } from "./capture.js";
export const VIDEO_PROTOCOL_VERSION = 3 as const;
export const VIDEO_RENDERER_VERSION = "0.1.0";
export const REMOTION_VERSION = "4.0.532";
export const VIDEO_KINDS = {
  scene: "prompthon.video.scene",
  layer: "prompthon.video.layer",
  segment: "prompthon.video.segment",
} as const;
export type Json =
  | null
  | boolean
  | number
  | string
  | Json[]
  | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
export type SegmentType =
  | "video"
  | "image"
  | "audio"
  | "text"
  | "caption"
  | "shape"
  | "lottie"
  | "zoom"
  | "custom";
export type Ease =
  | "linear"
  | "smooth"
  | "out"
  | "in"
  | "back"
  | "spring"
  | "hold"
  | "whip";
export interface Keyframe {
  id: string;
  frame: number;
  value: number | string;
  ease: Ease;
  bezier?: [number, number, number, number];
}
export type Keyframes = Record<string, Record<string, Keyframe>>;
export interface AssetRef {
  id: string;
  version: string;
  sha256: string;
  mimeType: string;
  name: string;
  size: number;
  durationSeconds?: number;
  width?: number;
  height?: number;
  category?: string;
}
export interface RendererRef {
  id: string;
  version: string;
}
export interface Transition {
  type: "none" | "fade" | "slide" | "wipe" | "iris" | "flip" | "zoom" | "blur";
  durationInFrames: number;
  direction?: "left" | "right" | "up" | "down";
}
export interface InteractionMarker {
  id: string;
  sceneId: string;
  localFrame: number;
  label?: string;
  kind: "pause";
}
export interface ResolvedInteractionMarker extends InteractionMarker {
  frame: number;
}
export interface ProjectData {
  captureDefaults?: CapturePolicy;
  name: string;
  width: number;
  height: number;
  fps: number;
  locale: string;
  background: string;
  description: string;
  interactionMarkers?: Record<string, InteractionMarker>;
  /** Saved Player version and edit anchors. Playback does not stop at these frames. */
  playerEdits?: { version: number; markers: Array<{ id: string; frame: number }> };
}
export interface SceneData {
  /** Hydrated Kandas Sheet, stored on its owning Scene Issue. */
  sheet?: SceneSheet;
  layout?: PanelLayout;
  completionRequirements?: CompletionRequirement[];
  body: string;
  name: string;
  order: number;
  durationInFrames: number;
  transition: Transition;
}
export interface LayerData {
  body: string;
  name: string;
  order: number;
  visible: boolean;
  locked: boolean;
  muted: boolean;
  magnetic: boolean;
}
export interface Cue {
  id: string;
  startFrame: number;
  endFrame: number;
  text: string;
  words?: Record<
    string,
    { text: string; startFrame: number; endFrame: number }
  >;
}
export interface Animation {
  type:
    | "none"
    | "fade"
    | "slide-up"
    | "slide-left"
    | "scale"
    | "bounce"
    | "wipe"
    | "rotate";
  durationInFrames: number;
  delayInFrames: number;
  ease: Ease;
}
export interface SegmentData {
  body: string;
  name: string;
  type: SegmentType;
  startFrame: number;
  durationInFrames: number;
  order: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  asset?: AssetRef;
  renderer: RendererRef;
  text: string;
  fontFamily: string;
  fontAsset?: AssetRef;
  fontSize: number;
  fontWeight: number;
  color: string;
  background: string;
  align: "left" | "center" | "right";
  lineHeight: number;
  letterSpacing: number;
  italic: boolean;
  underline: boolean;
  textStroke: number;
  textStrokeColor: string;
  borderRadius: number;
  borderWidth: number;
  borderColor: string;
  shadow: number;
  blur: number;
  brightness: number;
  contrast: number;
  saturation: number;
  grayscale: number;
  hue: number;
  fit: "contain" | "cover" | "fill";
  crop: { top: number; right: number; bottom: number; left: number };
  mask: {
    type: "none" | "circle" | "inset";
    radius: number;
    x: number;
    y: number;
  };
  sourceStartSeconds: number;
  speed: number;
  volume: number;
  fadeInFrames: number;
  fadeOutFrames: number;
  freeze: boolean;
  loop: boolean;
  shape: "rectangle" | "ellipse" | "line" | "arc" | "particles";
  stroke: string;
  strokeWidth: number;
  progress: number;
  enter: Animation;
  exit: Animation;
  keyframes: Keyframes;
  cues: Record<string, Cue>;
  captionStyle: "plain" | "highlight" | "pill";
  counter: {
    enabled: boolean;
    value: number;
    decimals: number;
    prefix: string;
    suffix: string;
  };
  zoom: {
    type: "in" | "out" | "in-out" | "shake";
    scale: number;
    x: number;
    y: number;
  };
  props: JsonObject;
  groupId?: string;
  sourceFiles?: Record<string, AssetRef>;
  rendererAssets?: Record<string, AssetRef>;
}
export interface VideoIssue {
  id: string;
  path: string;
  kind: string;
  title: string;
  creatorId: string;
  ownerId: string | null;
  metadata: JsonObject;
  tags: Array<{ key: string; value: Json }>;
  state: { name: string; data?: Json };
  revision: number;
  createdAt: string;
  updatedAt: string;
  createdByDelegationId: string;
  updatedByDelegationId: string;
}
export interface VideoEdge {
  prerequisiteId: string;
  dependentId: string;
  metadata?: JsonObject;
}
export interface VideoGraph {
  applicationId: string;
  rootIssueId: string;
  revision: number;
  issues: VideoIssue[];
  edges: VideoEdge[];
}
export interface VideoDocument {
  schemaVersion: 1 | 2 | 3;
  captureRelease?: { id: string; version: number; modes?: ("Anonymous" | "Identified")[]; teamAccess?: boolean };
  projectId: string;
  teamId: string | null;
  graph: VideoGraph;
  renderer: RendererRef;
}
export interface Publication {
  visibility: "team" | "public";
  mode: "snapshot" | "live";
  version: number;
  publishedGraphRevision: number | null;
  publishedAt: string | null;
}
export interface VideoSnapshot {
  document: VideoDocument;
  publicationArtifact?: AssetRef;
  publication: Publication;
  capabilities: { read: boolean; edit: boolean; publish: boolean };
  cursor: number;
}
export interface VideoChange {
  requestId: string;
  baseGraphRevision: number;
  createIssues: Array<
    Pick<
      VideoIssue,
      | "id"
      | "path"
      | "kind"
      | "title"
      | "metadata"
      | "tags"
      | "state"
      | "ownerId"
    >
  >;
  updateIssues: Array<{
    issueId: string;
    baseRevision: number;
    patch: Partial<Pick<VideoIssue, "title" | "metadata" | "tags" | "state">>;
  }>;
  deleteIssues: Array<{ issueId: string; baseRevision: number }>;
  putEdges: Array<{ edge: VideoEdge; base: VideoEdge | null }>;
  removeEdges: Array<{
    prerequisiteId: string;
    dependentId: string;
    base: VideoEdge;
  }>;
}
export interface ConflictField {
  issueId: string;
  path: string[];
  base: Json;
  current: Json;
  proposed: Json;
}
export interface AssetAccess {
  url: string;
  expiresIn: number;
  version: string;
  asset: AssetRef;
}
export type AssetResolver = (asset: AssetRef) => string;
export interface ScenePlacement {
  hasVideo: boolean;
  issue: VideoIssue;
  data: SceneData;
  startFrame: number;
  endFrame: number;
}
export interface SegmentPlacement {
  issue: VideoIssue;
  data: SegmentData;
  layer: VideoIssue;
  layerData: LayerData;
  scene: ScenePlacement | null;
  startFrame: number;
  endFrame: number;
  z: number;
}
