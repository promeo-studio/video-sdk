import {
  captureKey, captureField, gradeCapture,
  type SceneData,
  type CaptureTransport,
  type CaptureDefinition,
  type ScenePlacement,
  type SheetBlock,
  type Json,
  type PanelLayout,
} from "@prompthon/promeo-contracts";

export interface CaptureSnapshot {
  revision: number;
  entries: { address: { surfaceId: string; sheetId: string; blockId: string; key: string }; value: Json }[];
}

/** Owned by the embedding application, never deserialized from a project. */
export interface SceneHost {
  accountName?: string;
  capture?: CaptureTransport;
  currentActor(): Promise<string | null>;
  login(): void | Promise<void>;
  subscribe?(refresh: () => void): () => void;
  saveCapture?(submission: {
    actorId: string;
    projectId: string;
    sceneId: string;
    path: string[];
    capture: CaptureSnapshot;
  }): Promise<void>;
}

export const communitySceneHost: SceneHost = {
  accountName: "Prompthon",
  async capture(projectId, releaseId, request) {
    const path = "/api/community/video-playback/" + encodeURIComponent(projectId) +
      "/captures/" + encodeURIComponent(releaseId) + ("state" in request ? "/state" : "/submissions");
    const response = await fetch(path, {
      method:"POST", credentials: request.mode === "Anonymous" && !request.teamAccess ? "omit" : "same-origin",
      cache:"no-store", redirect:"error", signal:AbortSignal.timeout(12000),
      headers:{"Content-Type":"application/json"}, body:JSON.stringify(request),
    });
    if (!response.ok) throw new Error("capture_" + response.status);
    return response.json();
  },
  async currentActor() {
    if (!/^https?:$/.test(location.protocol)) throw new Error("Host session unavailable");
    const result = await fetch("/api/community/account", {
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json" },
    });
    if (result.status === 401 || result.status === 403) return null;
    if (!result.ok) throw new Error("Session unavailable");
    const data = await result.json();
    if (typeof data?.actorId !== "string" || !data.actorId.trim()) throw new Error("Invalid session");
    return data.actorId;
  },
  login() {
    window.open("/sign-in", "_blank", "popup,width=520,height=720,noopener,noreferrer");
  },
};

export interface SceneProgress {
  frame: number;
  played: number;
  passed: boolean;
  ended: boolean;
  scrollTop: number;
  layout?: PanelLayout;
  overrideDirection?: boolean;
  /** Wall clock deadline saved while a nested project is open. */
  pendingAdvance?: number;
  answers: Map<string, Json>;
  /** Local, explicit forward-action checks; selecting an option does not submit it. */
  masteryChecked: Set<string>;
  committed: Map<string,Json>;
  revealed: Set<string>;
  resubmit: Set<string>;
  reviews: Map<string, {block: SheetBlock; value?: Json; locale: string; definition?: CaptureDefinition}>;
  revision: number;
  completed: Set<string>;
}

export function initialProgress(): SceneProgress {
  return {
    frame: 0,
    played: 0,
    passed: false,
    ended: false,
    scrollTop: 0,
    answers: new Map(),
    masteryChecked: new Set(),
    committed: new Map(), revealed:new Set(), resubmit:new Set(), reviews:new Map(),
    completed: new Set(),
    revision: 0,
  };
}

export function answered(value: Json | undefined) {
  if (typeof value === "string") return !!value.trim();
  if (Array.isArray(value)) return value.length > 0;
  return value !== undefined && value !== null;
}

export function captureSnapshot(sceneId: string, scene: SceneData, progress: SceneProgress): CaptureSnapshot {
  const sheet = scene.sheet!;
  const entries: CaptureSnapshot["entries"] = [];
  for (const block of sheet.blocks) {
    const key = captureKey(block);
    const value = progress.answers.get(block.blockId);
    if (key && value !== undefined)
      entries.push({
        address: { surfaceId: sceneId, sheetId: sheet.sheetId, blockId: block.blockId, key },
        value,
      });
  }
  return { revision: progress.revision, entries };
}

/** Opt-in local mastery check for portable, answer-key-backed quizzes only. */
export function requiresCorrectCapture(block: SheetBlock): boolean {
  const field = captureField(block);
  return block.metadata?.mastery === true && block.prototypeId.startsWith("quiz_") &&
    field?.overrides.capture === "Local" && !!field.answerKey?.correctOptionIds.length;
}

export function masteryGrade(block: SheetBlock, value: Json | undefined): boolean | null {
  if (!requiresCorrectCapture(block)) return null;
  return gradeCapture(captureField(block)!.answerKey!.correctOptionIds, value);
}

/** Only an explicit Next/Finish action calls this. Never mark on option change. */
export function checkMasteryAnswers(scene: SceneData, progress: SceneProgress): boolean {
  let changed = false;
  if (!scene.completionRequirements?.includes("all-required-captures")) return changed;
  for (const block of scene.sheet?.blocks ?? []) {
    if (block.preset.required === false || !requiresCorrectCapture(block) ||
        !answered(progress.answers.get(block.blockId)) || progress.masteryChecked.has(block.blockId)) continue;
    progress.masteryChecked.add(block.blockId);
    changed = true;
  }
  return changed;
}

/** Every forward route, including the timer, goes through this predicate. */
export function completion(scene: SceneData, hasVideo: boolean, progress: SceneProgress) {
  const required: SheetBlock[] = [];
  const pending: SheetBlock[] = [];
  const rules = scene.completionRequirements ?? [];
  for (const block of scene.sheet?.blocks ?? []) {
    const nested = block.prototypeId === "promeo";
    const mustComplete = nested
      ? rules.includes("all-nested-projects")
      : rules.includes("all-required-captures") && captureKey(block) && block.preset.required !== false;
    if (!mustComplete) continue;
    required.push(block);
    if (nested ? !progress.completed.has(block.blockId) : (!answered(progress.answers.get(block.blockId)) ||
      (requiresCorrectCapture(block) && (!progress.masteryChecked.has(block.blockId) || masteryGrade(block, progress.answers.get(block.blockId)) !== true))))
      pending.push(block);
  }
  const mediaReady = !hasVideo || progress.ended;
  return { required, pending, mediaReady, ready: mediaReady && !pending.length };
}

/** A page earns one share for the video and one per mandatory Sheet task.
 * Reading-only pages are acknowledged by leaving forward. A seek never
 * completes a video. Backtracking doesn't erase frames already played. */
export function scenePercent(scene: ScenePlacement, state?: SceneProgress): number {
  if (!state) return 0;
  const { required, pending, ready } = completion(scene.data, scene.hasVideo, state);
  const total = Number(scene.hasVideo) + required.length;
  if (!total) return state.passed ? 100 : 0;
  if (ready) return 100;
  const media = scene.hasVideo ? (state.ended ? 100 : state.played) : 0;
  return Math.min(99, Math.floor((media + 100 * (required.length - pending.length)) / total));
}

/** Only pages successfully left forward can be crossed on a directory jump.
 * The current page is verified and saved by the regular advance handler. */
export function reachablePage(index: number, ready: boolean, states: readonly (SceneProgress | undefined)[]) {
  if (!ready) return index;
  let target = index + 1;
  while (target < states.length - 1 && states[target]?.passed) target++;
  return Math.min(target, states.length - 1);
}
