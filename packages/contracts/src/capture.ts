import { clone, id, projectData, scenes } from "./graph.js";
import { captureKey, type SheetBlock } from "./sheet.js";
import type { Json, JsonObject, VideoDocument, VideoGraph } from "./types.js";

export const captureModes = ["Local", "Anonymous", "Identified"] as const;
export const revealModes = [
  "Never",
  "OnPageComplete",
  "OnProjectComplete",
] as const;
export const submissionModes = ["Once", "Multiple"] as const;
export type CapturePolicy = {
  capture: (typeof captureModes)[number];
  reveal: (typeof revealModes)[number];
  resubmission: (typeof submissionModes)[number];
};
export type CaptureField = {
  questionId: string;
  optionsById: Record<string, Json>;
  optionOrder: string[];
  answerKey?: { correctOptionIds: string[] };
  referenceAnswer?: string;
  overrides: { [K in keyof CapturePolicy]?: CapturePolicy[K] | "Inherit" };
};
export const defaultCapturePolicy: CapturePolicy = {
  capture: "Local",
  reveal: "Never",
  resubmission: "Once",
};

export interface CaptureDefinition extends CapturePolicy {
  questionId: string;
  sceneId: string;
  sheetId: string;
  blockId: string;
  key: string;
  kind: string;
  prompt: Json;
  optionsById: Record<string, Json>;
  optionOrder: string[];
  correctOptionIds: string[];
  referenceAnswer?: string;
  required: boolean;
  instancePath: string[];
}

export const captureField = (block: SheetBlock) =>
  block.metadata?.captureField as CaptureField | undefined;

export function resolvePolicy(
  defaults: CapturePolicy,
  field: CaptureField,
): CapturePolicy {
  const { capture, reveal, resubmission } = field.overrides;
  return {
    capture: !capture || capture === "Inherit" ? defaults.capture : capture,
    reveal: !reveal || reveal === "Inherit" ? defaults.reveal : reveal,
    resubmission:
      !resubmission || resubmission === "Inherit"
        ? defaults.resubmission
        : resubmission,
  };
}

export const choiceKinds = new Set([
  "survey_single_choice",
  "survey_multi_choice",
  "survey_dropdown",
  "survey_yes_no",
  "quiz_choice",
  "quiz_single_choice",
  "quiz_multi_choice",
]);

export function supportsCapture(block: SheetBlock) {
  return (
    block.schemaVersion === 1 &&
    (choiceKinds.has(block.prototypeId) ||
      ["free_text_input", "long_text_input"].includes(block.prototypeId))
  );
}

export function withCapture(
  block: SheetBlock,
  field: CaptureField,
): SheetBlock {
  return {
    ...block,
    metadata: { ...block.metadata, captureField: field as JsonObject },
  };
}

/** Convert indices exactly once, while the legacy order is still available. */
export function upgradeCaptureBlock(block: SheetBlock): SheetBlock {
  if (!supportsCapture(block) || captureField(block)) return block;
  const { options, correctIndex, correctIndices, ...preset } = block.preset;
  const yesNo = block.prototypeId === "survey_yes_no";
  const values: Json[] = yesNo
    ? [
        { default: "Yes", zh: "是" },
        { default: "No", zh: "否" },
      ]
    : Array.isArray(options)
      ? options
      : [];
  const optionOrder = values.map(() => id());
  const correct = Array.isArray(correctIndices)
    ? correctIndices
    : typeof correctIndex === "number"
      ? [correctIndex]
      : [];
  const field: CaptureField = {
    questionId: id(),
    optionOrder,
    overrides: {},
    optionsById: Object.fromEntries(
      values.map((label, i) => [optionOrder[i], label]),
    ),
  };
  if (correct.length) {
    field.answerKey = {
      correctOptionIds: correct.map((index) => {
        if (typeof index !== "number" || !optionOrder[index])
          throw new Error("Invalid legacy answer");
        return optionOrder[index];
      }),
    };
  }
  return withCapture({ ...block, preset }, field);
}

export function enableCapture(
  document: VideoDocument,
  policy?: CapturePolicy,
): VideoDocument {
  const next = clone(document);
  delete next.captureRelease;
  next.schemaVersion = 3;
  const project = projectData(next.graph);
  project.captureDefaults = {
    ...(policy ?? project.captureDefaults ?? defaultCapturePolicy),
  };
  for (const { data } of scenes(next.graph)) {
    if (!data.sheet) continue;
    const blocks = data.sheet.blocks.map(upgradeCaptureBlock);
    if (blocks.some((b, i) => b !== data.sheet!.blocks[i])) {
      data.sheet.blocks = blocks;
      data.sheet.revision++;
    }
  }
  return next;
}

export function copyCaptureBlock(block: SheetBlock) {
  const copy = clone(block);
  copy.blockId = id();
  const field = captureField(copy);
  if (field) {
    field.questionId = id();
    const keys = new Map(field.optionOrder.map((key) => [key, id()]));
    field.optionsById = Object.fromEntries(
      field.optionOrder.map((key) => [keys.get(key)!, field.optionsById[key]]),
    );
    field.optionOrder = [...keys.values()];
    if (field.answerKey)
      field.answerKey.correctOptionIds = field.answerKey.correctOptionIds.map(
        (key) => keys.get(key)!,
      );
  }
  return copy;
}

export function graphProtocol(
  graph: VideoGraph,
): VideoDocument["schemaVersion"] {
  if (projectData(graph).captureDefaults) return 3;
  return scenes(graph).some((s) => s.data.sheet) ? 2 : 1;
}

export function captureDefinitions(
  graph: VideoGraph,
  instancePath: string[] = [],
): CaptureDefinition[] {
  const defaults = projectData(graph).captureDefaults;
  if (!defaults) return [];
  const items: CaptureDefinition[] = [];
  for (const { data, issue } of scenes(graph)) {
    const sheet = data.sheet;
    if (!sheet) continue;
    for (const block of sheet.blocks) {
      const field = captureField(block);
      if (!field) continue;
      items.push({
        ...resolvePolicy(defaults, field),
        instancePath,
        questionId: field.questionId,
        sceneId: issue.id,
        sheetId: sheet.sheetId,
        blockId: block.blockId,
        key: captureKey(block)!,
        kind: block.prototypeId,
        prompt:
          block.preset.label ??
          block.preset.question ??
          block.preset.title ??
          "",
        optionsById: field.optionsById,
        optionOrder: field.optionOrder,
        correctOptionIds: field.answerKey?.correctOptionIds ?? [],
        ...(field.referenceAnswer
          ? { referenceAnswer: field.referenceAnswer }
          : {}),
        required:
          !!data.completionRequirements?.includes("all-required-captures") &&
          block.preset.required !== false,
      });
    }
  }
  return items;
}

export function validResponse(definition: CaptureDefinition, value: Json) {
  if (!choiceKinds.has(definition.kind))
    return typeof value === "string" && value.length <= 32000 && !!value.trim();
  const list = definition.kind.endsWith("multi_choice") ? value : [value];
  return (
    Array.isArray(list) &&
    list.length > 0 &&
    new Set(list).size === list.length &&
    list.every(
      (v) => typeof v === "string" && Object.hasOwn(definition.optionsById, v),
    )
  );
}

export function gradeCapture(
  correct: readonly string[],
  value: Json | undefined,
): boolean | null {
  if (
    !correct.length ||
    value == null ||
    value === "" ||
    (Array.isArray(value) && !value.length)
  )
    return null;
  const chosen = Array.isArray(value) ? value : [value];
  return (
    correct.length === chosen.length &&
    correct.every((key) => chosen.includes(key))
  );
}

export interface CaptureRequest {
  mode: "Anonymous" | "Identified";
  attemptId: string;
  requestId: string;
  anonymousId?: string;
  expectedActor?: string;
  packageHash?: string;
  teamAccess?: boolean;
  instancePath: string[];
  sceneId: string;
  answersById: Record<
    string,
    { value: Json; afterReveal: boolean; ordinal: number; sequenceId: string }
  >;
}
export interface CaptureReceipt {
  requestId: string;
  itemsById: Record<
    string,
    { status: "accepted" | "inherited"; value: Json; sourceReleaseId: string }
  >;
}

export type CaptureStateRequest = Pick<
  CaptureRequest,
  "mode" | "anonymousId" | "expectedActor" | "packageHash" | "teamAccess"
> & {
  state: true;
};
export type CaptureState = {
  answers: Array<{
    questionId: string;
    instancePath: string[];
    value: Json;
    sourceReleaseId: string;
    ordinal: number;
  }>;
};
export type CaptureTransport = (
  projectId: string,
  releaseId: string,
  request: CaptureRequest | CaptureStateRequest,
) => Promise<CaptureReceipt | CaptureState>;

export function captureAddress(path: string[], questionId: string) {
  return JSON.stringify([...path, questionId]);
}
