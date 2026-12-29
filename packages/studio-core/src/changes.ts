import {
  clone,
  diffGraph,
  graphProtocol,
  parseChange,
  parseDocument,
  validateGraph,
  type VideoDocument,
  type VideoChange,
  type VideoSnapshot,
  type VideoIssue,
} from "@prompthon/promeo-contracts";
import { StudioError } from "./index.js";
const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  return `{${Object.entries(value)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => `${JSON.stringify(key)}:${canonicalJson(v)}`)
    .join(",")}}`;
}
export function applyLocalChange(
  current: VideoDocument,
  raw: VideoChange,
): VideoDocument {
  const change = parseChange(raw);
  if (change.baseGraphRevision !== current.graph.revision)
    throw new StudioError(
      "studio_conflict",
      "The project changed. Your edits are retained; refresh and resolve before resubmitting.",
      409,
      { current },
    );
  const next = clone(current),
    nodes = new Map(next.graph.issues.map((n) => [n.id, n]));
  const conflict = () => {
    throw new StudioError(
      "studio_conflict",
      "The project changed. Your edits are retained.",
      409,
      { current },
    );
  };
  for (const input of change.createIssues) {
    if (nodes.has(input.id)) conflict();
    const now = new Date().toISOString();
    nodes.set(input.id, {
      ...clone(input),
      revision: 1,
      creatorId: "local",
      createdAt: now,
      updatedAt: now,
      createdByDelegationId: "local",
      updatedByDelegationId: "local",
    } as VideoIssue);
  }
  for (const input of change.updateIssues) {
    const node = nodes.get(input.issueId);
    if (!node || node.revision !== input.baseRevision) conflict();
    nodes.set(input.issueId, {
      ...node!,
      ...clone(input.patch),
      revision: node!.revision + 1,
    });
  }
  for (const input of change.deleteIssues) {
    const node = nodes.get(input.issueId);
    if (!node || node.revision !== input.baseRevision || node.kind === "root")
      conflict();
    nodes.delete(input.issueId);
  }
  const key = (e: { prerequisiteId: string; dependentId: string }) =>
    JSON.stringify([e.prerequisiteId, e.dependentId]);
  const edges = new Map(
    next.graph.edges
      .filter((e) => nodes.has(e.prerequisiteId) && nodes.has(e.dependentId))
      .map((e) => [key(e), e]),
  );
  for (const input of change.removeEdges) {
    if (!equal(edges.get(key(input)), input.base)) conflict();
    edges.delete(key(input));
  }
  for (const input of change.putEdges) {
    if (!equal(edges.get(key(input.edge)) ?? null, input.base)) conflict();
    edges.set(key(input.edge), clone(input.edge));
  }
  next.graph.issues = [...nodes.values()];
  next.graph.edges = [...edges.values()];
  next.graph.revision++;
  validateGraph(next.graph);
  delete next.captureRelease;
  next.schemaVersion = graphProtocol(next.graph);
  return parseDocument(next);
}
export function replaceAssetRefs(
  document: VideoDocument,
  old: { id: string; version: string },
  asset: import("@prompthon/promeo-contracts").AssetRef,
): VideoDocument {
  const walk = (value: any): any => {
    if (!value || typeof value !== "object") return value;
    if (
      value.id === old.id &&
      value.version === old.version &&
      typeof value.sha256 === "string"
    )
      return clone(asset);
    return Array.isArray(value)
      ? value.map(walk)
      : Object.fromEntries(
          Object.entries(value).map(([key, v]) => [key, walk(v)]),
        );
  };
  const draft = walk(document);
  delete draft.captureRelease;
  return parseDocument(draft);
}
export function localProjectSnapshot(document: VideoDocument): VideoSnapshot {
  return {
    document,
    publication: {
      visibility: "team",
      mode: "snapshot",
      version: 0,
      publishedGraphRevision: null,
      publishedAt: null,
    },
    capabilities: { read: true, edit: true, publish: false },
    cursor: document.graph.revision,
  };
}
export function restoredDocument(
  current: VideoDocument,
  historical: VideoDocument,
): VideoDocument {
  const next = clone(historical);
  delete next.captureRelease;
  next.projectId = current.projectId;
  next.teamId = current.teamId;
  next.graph.applicationId = current.graph.applicationId;
  next.graph.rootIssueId = current.graph.rootIssueId;
  next.graph.revision = current.graph.revision + 1;
  next.graph.issues = next.graph.issues.map((n) => ({
    ...n,
    revision: next.graph.revision,
  }));
  return parseDocument(next);
}
/** History inverses compare against certified SQLite revisions, preserving newer unrelated leaves. */
export function rebaseHistoryChange(
  current: VideoDocument,
  change: VideoChange,
  historical: VideoDocument,
): VideoChange {
  const next = clone(current),
    base = new Map(historical.graph.issues.map((i) => [i.id, i]));
  const conflict = (
    issueId: string,
    path: string[],
    before: unknown,
    now: unknown,
    wanted: unknown,
  ): never => {
    throw new StudioError(
      "studio_conflict",
      "The project changed. Your edits are retained.",
      409,
      {
        current,
        conflicts: [
          {
            issueId,
            path,
            base: before ?? null,
            current: now ?? null,
            proposed: wanted ?? null,
          },
        ],
      },
    );
  };
  const merge = (
    before: any,
    wanted: any,
    now: any,
    issueId: string,
    path: string[],
  ): any => {
    if (equal(before, wanted)) return now;
    if (equal(before, now) || equal(wanted, now)) return clone(wanted);
    if (
      before &&
      wanted &&
      now &&
      [before, wanted, now].every(
        (v) => typeof v === "object" && !Array.isArray(v),
      )
    ) {
      const result = { ...now };
      for (const key of new Set([
        ...Object.keys(before),
        ...Object.keys(wanted),
      ])) {
        const value = merge(before[key], wanted[key], now[key], issueId, [
          ...path,
          key,
        ]);
        if (value === undefined) delete result[key];
        else result[key] = value;
      }
      return result;
    }
    return conflict(issueId, path, before, now, wanted);
  };
  const projected = applyLocalChange(historical, change),
    wanted = new Map(projected.graph.issues.map((i) => [i.id, i]));
  for (const item of change.updateIssues) {
    const old = base.get(item.issueId),
      now = next.graph.issues.find((i) => i.id === item.issueId),
      target = wanted.get(item.issueId);
    if (!old || !now || !target) conflict(item.issueId, [], old, now, target);
    for (const key of Object.keys(item.patch) as Array<keyof typeof item.patch>)
      (now as any)[key] = merge(
        old![key],
        target![key],
        now![key],
        item.issueId,
        [key],
      );
  }
  for (const item of change.createIssues) {
    if (next.graph.issues.some((i) => i.id === item.id))
      conflict(
        item.id,
        [],
        null,
        next.graph.issues.find((i) => i.id === item.id),
        item,
      );
    next.graph.issues.push(wanted.get(item.id)!);
  }
  for (const item of change.deleteIssues) {
    const old = base.get(item.issueId),
      now = next.graph.issues.find((i) => i.id === item.issueId);
    if (!old || !now) conflict(item.issueId, [], old, now, null);
    for (const key of ["title", "metadata", "tags", "state"] as const)
      if (!equal(old![key], now![key]))
        conflict(item.issueId, [key], old![key], now![key], null);
    next.graph.issues = next.graph.issues.filter((i) => i.id !== item.issueId);
    next.graph.edges = next.graph.edges.filter(
      (e) =>
        e.prerequisiteId !== item.issueId && e.dependentId !== item.issueId,
    );
  }
  const edgeKey = (e: { prerequisiteId: string; dependentId: string }) =>
    JSON.stringify([e.prerequisiteId, e.dependentId]);
  for (const item of change.removeEdges) {
    const now = next.graph.edges.find((e) => edgeKey(e) === edgeKey(item));
    if (!equal(now, item.base))
      conflict(item.prerequisiteId, ["parent"], item.base, now, null);
    next.graph.edges = next.graph.edges.filter(
      (e) => edgeKey(e) !== edgeKey(item),
    );
  }
  for (const item of change.putEdges) {
    const now = next.graph.edges.find(
      (e) => e.prerequisiteId === item.edge.prerequisiteId,
    );
    const old = historical.graph.edges.find(
      (e) => e.prerequisiteId === item.edge.prerequisiteId,
    );
    if (now && !equal(now, old) && !equal(now, item.edge))
      conflict(item.edge.prerequisiteId, ["parent"], old, now, item.edge);
    next.graph.edges = next.graph.edges.filter(
      (e) => edgeKey(e) !== edgeKey(item.edge),
    );
    next.graph.edges.push(clone(item.edge));
  }
  try {
    validateGraph(next.graph);
  } catch {
    throw new StudioError(
      "studio_conflict",
      "The project changed. Your edits are retained.",
      409,
      { current },
    );
  }
  return diffGraph(current.graph, next.graph, change.requestId);
}
