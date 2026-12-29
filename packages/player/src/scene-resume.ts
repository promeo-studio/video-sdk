import {
  blockAsset,
  captureDefinitions,
  captureField,
  gradeCapture,
  projectData,
  segments,
  validResponse,
  type CaptureDefinition,
  type ScenePlacement,
  type SheetBlock,
  type VideoDocument,
} from "@prompthon/promeo-contracts";
import { resumeFrame, type PlaybackPageProgress } from "./progress.js";
import {
  completion,
  initialProgress,
  requiresCorrectCapture,
  type SceneProgress,
} from "./scene-progress.js";

export function sceneResumeMetadata(document: VideoDocument) {
  const clips = new Map<string, [string, number, string, boolean][]>();
  for (const clip of segments(document.graph)) {
    if (!clip.scene) continue;
    const sceneId = clip.scene.issue.id;
    const list = clips.get(sceneId) ?? [];
    list.push([
      clip.issue.id,
      clip.issue.revision,
      clip.data.asset?.sha256 ?? "",
      clip.layerData.visible,
    ]);
    clips.set(sceneId, list);
  }
  const captures = new Map<string, CaptureDefinition[]>();
  for (const capture of captureDefinitions(document.graph)) {
    const list = captures.get(capture.sceneId) ?? [];
    if (capture.capture === "Local") list.push(capture);
    captures.set(capture.sceneId, list);
  }
  const { fps, locale } = projectData(document.graph);
  return { clips, captures, fps, locale };
}
type SceneResumeMetadata = ReturnType<typeof sceneResumeMetadata>;

function mediaRevision(scene: ScenePlacement, metadata: SceneResumeMetadata) {
  const clips = [...(metadata.clips.get(scene.issue.id) ?? [])].sort(
    ([a], [b]) => a.localeCompare(b),
  );
  return JSON.stringify([scene.hasVideo, scene.data.durationInFrames, clips]);
}

function questionSignature(item: CaptureDefinition) {
  return JSON.stringify([
    item.kind,
    item.prompt,
    Object.keys(item.optionsById)
      .sort()
      .map((key) => [key, item.optionsById[key]]),
  ]);
}

function links(scene: ScenePlacement) {
  return (scene.data.sheet?.blocks ?? []).flatMap((block) => {
    const asset = block.prototypeId === "promeo" && blockAsset(block);
    return asset
      ? [{ blockId: block.blockId, assetVersion: asset.sha256 }]
      : [];
  });
}

export function saveSceneProgress(
  scene: ScenePlacement,
  metadata: SceneResumeMetadata,
  path: string[],
  state: SceneProgress,
): PlaybackPageProgress {
  const questions = (metadata.captures.get(scene.issue.id) ?? []).flatMap(
    (item) => {
      const value = state.answers.get(item.blockId);
      if (value === undefined || !validResponse(item, value)) return [];
      return [
        {
          questionId: item.questionId,
          signature: questionSignature(item),
          value,
          checked: state.masteryChecked.has(item.blockId),
          committed:
            state.committed.has(item.blockId) &&
            !state.resubmit.has(item.blockId),
          revealed: state.revealed.has(item.blockId),
        },
      ];
    },
  );
  return {
    path,
    frame: state.frame,
    fps: metadata.fps,
    mediaRevision: mediaRevision(scene, metadata),
    passed: state.passed,
    played: state.played,
    ended: state.ended,
    scrollTop: state.scrollTop,
    questions,
    completedProjects: links(scene).filter((project) =>
      state.completed.has(project.blockId),
    ),
  };
}

export function restoreSceneProgress(
  page: PlaybackPageProgress,
  scene: ScenePlacement,
  metadata: SceneResumeMetadata,
): SceneProgress {
  const state = initialProgress();
  const compatibleMedia = page.mediaRevision === mediaRevision(scene, metadata);
  const blocks = new Map<string, SheetBlock>(
    (scene.data.sheet?.blocks ?? []).map((block) => [block.blockId, block]),
  );
  state.frame = resumeFrame(page, metadata.fps, scene.data.durationInFrames);
  state.scrollTop =
    typeof page.scrollTop === "number" && Number.isFinite(page.scrollTop)
      ? Math.max(0, page.scrollTop)
      : 0;
  if (compatibleMedia) {
    state.ended = page.ended === true;
    state.played =
      typeof page.played === "number" && Number.isFinite(page.played)
        ? Math.max(0, Math.min(100, page.played))
        : 0;
  }
  for (const project of links(scene)) {
    if (
      page.completedProjects?.some(
        (saved) =>
          saved.blockId === project.blockId &&
          saved.assetVersion === project.assetVersion,
      )
    ) {
      state.completed.add(project.blockId);
    }
  }
  const answers = new Map(
    page.questions?.map((question) => [question.questionId, question]),
  );
  for (const item of metadata.captures.get(scene.issue.id) ?? []) {
    const saved = answers.get(item.questionId);
    if (
      !saved ||
      saved.signature !== questionSignature(item) ||
      !validResponse(item, saved.value)
    )
      continue;
    const block = blocks.get(item.blockId);
    if (!block) continue;
    state.answers.set(item.blockId, saved.value);
    if (saved.checked) state.masteryChecked.add(item.blockId);
    if (saved.committed) state.committed.set(item.blockId, saved.value);
    const field = captureField(block);
    if (
      saved.committed &&
      field &&
      (field.answerKey || field.referenceAnswer) &&
      item.reveal !== "Never"
    ) {
      state.reviews.set(item.blockId, {
        block,
        value: saved.value,
        locale: metadata.locale,
        definition: item,
      });
      if (
        saved.revealed &&
        (!requiresCorrectCapture(block) ||
          gradeCapture(item.correctOptionIds, saved.value) === true)
      ) {
        state.revealed.add(item.blockId);
      }
    }
  }
  state.passed =
    page.passed === true && completion(scene.data, scene.hasVideo, state).ready;
  return state;
}
