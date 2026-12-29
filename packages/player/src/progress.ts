import type { Json } from "@prompthon/promeo-contracts";

/** Project identity stays stable across releases. A host can isolate accounts or placements by scope. */
export interface PlaybackProgressKey {
  projectId: string;
  scope?: string;
}

export interface PlaybackQuestionProgress {
  questionId: string;
  signature: string;
  value: Json;
  checked?: boolean;
  committed?: boolean;
  revealed?: boolean;
}

export interface PlaybackPageProgress {
  path: string[];
  frame: number;
  fps: number;
  mediaRevision: string;
  passed?: boolean;
  ended?: boolean;
  played?: number;
  scrollTop?: number;
  questions?: PlaybackQuestionProgress[];
  completedProjects?: { blockId: string; assetVersion: string }[];
}

/** Frames are relative to the last Scene in each path. updatedAt is milliseconds since the epoch. */
export interface PlaybackProgress {
  schemaVersion: 1;
  revision: string;
  checkpointId: string;
  updatedAt: number;
  cursor: string[];
  completed?: boolean;
  pages: PlaybackPageProgress[];
}

/** save must atomically keep the newer checkpoint if multiple players write this key. */
export interface PlaybackProgressStore {
  load(key: PlaybackProgressKey): Promise<PlaybackProgress | null>;
  save(key: PlaybackProgressKey, checkpoint: PlaybackProgress): Promise<void>;
}

/** The host supplies authorization, endpoints, and idempotency by checkpointId. */
export interface PlaybackProgressSync {
  pull?(
    key: PlaybackProgressKey,
    signal: AbortSignal,
  ): Promise<PlaybackProgress | null>;
  push(
    key: PlaybackProgressKey,
    checkpoint: PlaybackProgress,
    signal: AbortSignal,
  ): Promise<void>;
}

export interface PlaybackProgressOptions {
  /** Defaults to IndexedDB in browsers. Pass false to disable progress for a preview. */
  progressStore?: PlaybackProgressStore | false;
  progressScope?: string;
  /** Optional background sync. No adapter means no network requests. */
  progressSync?: PlaybackProgressSync;
  onProgressError?: (error: unknown, source: "storage" | "sync") => void;
}

export const PLAYBACK_PROGRESS_MAX_BYTES = 2 * 1024 * 1024;

export function encodeProgressKey(key: PlaybackProgressKey) {
  if (
    typeof key?.projectId !== "string" ||
    !key.projectId ||
    key.projectId.length > 512 ||
    (key.scope !== undefined &&
      (typeof key.scope !== "string" || key.scope.length > 512))
  ) {
    throw new Error("Invalid playback progress key");
  }
  return JSON.stringify([key.scope ?? "", key.projectId]);
}

const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const path = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length >= 2 &&
  v.length <= 8 &&
  v.every((id) => typeof id === "string" && id.length > 0 && id.length <= 512);
const count = (v: unknown) =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

export function validPlaybackProgress(
  value: unknown,
  key: PlaybackProgressKey,
): value is PlaybackProgress {
  if (
    !object(value) ||
    value.schemaVersion !== 1 ||
    typeof value.checkpointId !== "string" ||
    value.checkpointId.length > 128 ||
    typeof value.revision !== "string" ||
    !count(value.updatedAt) ||
    !path(value.cursor) ||
    value.cursor[0] !== key.projectId ||
    !Array.isArray(value.pages) ||
    value.pages.length > 2000
  )
    return false;
  return value.pages.every(
    (page) =>
      object(page) &&
      path(page.path) &&
      page.path[0] === key.projectId &&
      count(page.frame) &&
      typeof page.fps === "number" &&
      Number.isFinite(page.fps) &&
      page.fps > 0 &&
      typeof page.mediaRevision === "string" &&
      (page.questions === undefined ||
        (Array.isArray(page.questions) &&
          page.questions.every(
            (q) =>
              object(q) &&
              typeof q.questionId === "string" &&
              typeof q.signature === "string",
          ))) &&
      (page.completedProjects === undefined ||
        (Array.isArray(page.completedProjects) &&
          page.completedProjects.every(
            (p) =>
              object(p) &&
              typeof p.blockId === "string" &&
              typeof p.assetVersion === "string",
          ))),
  );
}

export function compareProgress(a: PlaybackProgress, b: PlaybackProgress) {
  return (
    a.updatedAt - b.updatedAt || a.checkpointId.localeCompare(b.checkpointId)
  );
}

export function resumeFrame(
  page: Pick<PlaybackPageProgress, "frame" | "fps">,
  fps: number,
  frameCount: number,
) {
  return Math.max(
    0,
    Math.min(frameCount - 1, Math.round((page.frame * fps) / page.fps)),
  );
}
