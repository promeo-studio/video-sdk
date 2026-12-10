import {
  clone,
  diffGraph,
  overlayDraft,
  type VideoChange,
  type VideoDocument,
} from "@prompthon/promeo-contracts";

export interface Pending {
  base: VideoDocument;
  submitted: VideoDocument;
  change: VideoChange;
  intent?: "undo" | "redo";
}
export interface History {
  before: VideoDocument;
  after: VideoDocument;
}

export function historyOperation(
  entry: History,
  current: VideoDocument,
  redo: boolean,
): Pending {
  const before = redo ? entry.before : entry.after,
    wanted = redo ? entry.after : entry.before;
  return {
    base: clone(current),
    submitted: overlayDraft(before, wanted, current),
    // Keep the certified original baseline, so another member's later edit to
    // the same field still requires an explicit conflict decision.
    change: diffGraph(before.graph, wanted.graph),
    intent: redo ? "redo" : "undo",
  };
}

export function acknowledgedHistory(
  past: History[],
  future: History[],
  operation: Pending,
  acknowledged: VideoDocument,
): [History[], History[]] {
  const inverse = overlayDraft(
    operation.submitted,
    operation.base,
    acknowledged,
  );
  if (operation.intent === "undo")
    return [
      past.slice(0, -1),
      [...future, { before: acknowledged, after: inverse }].slice(-100),
    ];
  return [
    [...past, { before: inverse, after: acknowledged }].slice(-100),
    operation.intent === "redo" ? future.slice(0, -1) : [],
  ];
}
