import type { AssetRef, Cue, VideoDocument } from "@prompthon/promeo-contracts";
import type { ExportJob } from "./ports.js";

export type ExportFormat = "mp4" | "wav" | "png";
export interface EditorExportOptions {
  format: ExportFormat;
  name: string;
  /** Half-open project frame range. PNG uses the first frame. */
  startFrame: number;
  endFrame: number;
  scale?: 0.5 | 1;
  quality?: "draft" | "standard" | "high";
  saveToBinding?: boolean;
}

export interface SequenceGroup {
  id: string;
  revision: number;
  title: string;
  members: string[];
}

export interface MediaRange {
  asset: AssetRef;
  sourceStart: number;
  sourceDuration: number;
  fps: number;
  /** When supplied, the operation treats the source as a still. */
  still?: boolean;
}
export const mediaOperations = [
  "proxy", "transcode", "reverse", "retime", "stabilize", "enhance", "colorkey", "lumakey",
  "denoise", "loudness", "enhance-voice", "telephone", "robot", "high-voice", "reverb",
  "isolate", "remove-voice", "extract-audio", "captions", "speech", "cutout", "lut",
] as const;
export type MediaOperation = typeof mediaOperations[number];
export interface MediaTaskInput {
  requestId: string;
  operation: MediaOperation;
  range?: MediaRange;
  cameraPosition?: { x: number; y: number };
  points?: { frame: number; rate: number }[];
  frames?: number;
  duration?: number;
  amount?: number;
  color?: string;
  lut?: AssetRef;
  language?: string;
  text?: string;
  voice?: string;
  sample?: AssetRef;
  subject?: "person" | "object";
  strokes?: { x: number; y: number; include: boolean }[];
}

export interface MediaTask {
  id: string;
  operation: MediaOperation;
  status: "queued" | "running" | "completed" | "cancelled" | "failed";
  progress?: number;
  asset?: AssetRef;
  proxyUrl?: string;
  cues?: Cue[];
  error?: string;
}
export const editorModelKinds = ["whisper", "kokoro", "pocket", "sam2", "realesrgan", "demucs"] as const;
export type EditorModelKind = typeof editorModelKinds[number];
export interface MediaTools {
  ffmpeg: boolean;
  models: { kind: EditorModelKind; ready: boolean; model?: string }[];
}
export interface WorkspaceSound {
  id: string;
  title: string;
  kind: "sound" | "voice";
  asset: AssetRef;
  projectId: string;
}
export interface EditorServices {
  audioLibrary?: {
    list(): Promise<{ items: WorkspaceSound[] }>;
    add(input: Omit<WorkspaceSound, "id">): Promise<WorkspaceSound>;
    remove(id: string): Promise<void>;
    copy(id: string, projectId: string): Promise<AssetRef>;
  };
  groups: {
    list(): Promise<{ items: SequenceGroup[] }>;
    save(input: SequenceGroup): Promise<SequenceGroup>;
  };
  media: {
    tools(): Promise<MediaTools>;
    configure(model: EditorModelKind, modelPath: string | null): Promise<MediaTools>;
    create(projectId: string, input: MediaTaskInput): Promise<MediaTask>;
    get(projectId: string, id: string): Promise<MediaTask>;
    cancel(projectId: string, id: string): Promise<MediaTask>;
  };
  export: (projectId: string, document: VideoDocument, options: EditorExportOptions) => Promise<ExportJob & { format?: ExportFormat; filename?: string }>;
}
