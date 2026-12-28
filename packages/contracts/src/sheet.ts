import type { AssetRef, JsonObject, SceneData } from "./types.js";

/** The root is level one. Applies to the active project path, not sibling count. */
export const MAX_PROJECT_LEVELS = 3;

// Structural Kandas v1 wire types. No host runtime or UI dependency in contracts.
export interface SheetBlock {
  blockId: string;
  prototypeId: string;
  schemaVersion: number;
  preset: JsonObject;
  metadata?: JsonObject;
}

export interface SceneSheet {
  sheetId: string;
  revision: number;
  title?: { default: string; translations?: Record<string, string> };
  blocks: SheetBlock[];
  metadata?: JsonObject;
}

export type CompletionRequirement = "all-required-captures" | "all-nested-projects";
export interface PanelLayout {
  direction: "horizontal" | "vertical";
  videoFirst: boolean;
  videoRatio: number;
}

export function blockAsset(block: SheetBlock): AssetRef | undefined {
  return block.metadata?.asset as unknown as AssetRef | undefined;
}

// Only known passive prototypes may render anonymously. A new prototype needs
// an explicit review before it can be added to this list.
const passive = new Set(["rich_text", "title", "quote", "callout", "image", "audio", "promeo"]);
export function captureKey(block: SheetBlock): string | undefined {
  const id = block.prototypeId;
  if (typeof block.metadata?.captureKey === "string") return block.metadata.captureKey;
  if (id === "free_text_input" || id === "long_text_input") return "responseText";
  if (id.startsWith("quiz_")) return "answer";
  if (id.startsWith("survey_")) return "response";
  if (block.schemaVersion !== 1 || !passive.has(id) || block.metadata?.capture || block.preset.capture)
    return "value";
  return undefined;
}

export function requiresLogin(scene: SceneData) {
  return !!scene.sheet?.blocks.some((block) => captureKey(block) !== undefined && !block.metadata?.captureField);
}
