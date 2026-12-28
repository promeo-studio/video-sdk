import { graphProtocol } from "./capture.js";
import { clone, nodeData, parentId, setNodeData } from "./graph.js";
import type {
  Json,
  JsonObject,
  ProjectData,
  SegmentData,
  VideoChange,
  VideoDocument,
  VideoGraph,
  VideoIssue,
} from "./types.js";

const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const edgeKey = (e: { prerequisiteId: string; dependentId: string }) =>
  `${e.prerequisiteId}\u0000${e.dependentId}`;
export function diffGraph(
  base: VideoGraph,
  next: VideoGraph,
  requestId: string = crypto.randomUUID(),
): VideoChange {
  const before = new Map(base.issues.map((i) => [i.id, i])),
    after = new Map(next.issues.map((i) => [i.id, i]));
  const bEdges = new Map(base.edges.map((e) => [edgeKey(e), e])),
    nEdges = new Map(next.edges.map((e) => [edgeKey(e), e]));
  return {
    requestId,
    baseGraphRevision: base.revision,
    createIssues: next.issues
      .filter((i) => !before.has(i.id))
      .map(({ id, path, kind, title, metadata, tags, state, ownerId }) => ({
        id,
        path,
        kind,
        title,
        metadata,
        tags,
        state,
        ownerId,
      })),
    updateIssues: next.issues.flatMap((i) => {
      const b = before.get(i.id);
      if (!b) return [];
      const patch: Record<string, unknown> = {};
      for (const field of ["title", "metadata", "tags", "state"] as const)
        if (!equal(b[field], i[field])) patch[field] = i[field];
      return Object.keys(patch).length
        ? [{ issueId: i.id, baseRevision: b.revision, patch }]
        : [];
    }),
    deleteIssues: base.issues
      .filter((i) => !after.has(i.id))
      .map((i) => ({ issueId: i.id, baseRevision: i.revision })),
    putEdges: next.edges
      .filter((e) => !equal(bEdges.get(edgeKey(e)), e))
      .map((edge) => ({ edge, base: bEdges.get(edgeKey(edge)) ?? null })),
    removeEdges: base.edges
      .filter(
        (e) =>
          !nEdges.has(edgeKey(e)) &&
          after.has(e.prerequisiteId) &&
          after.has(e.dependentId),
      )
      .map((e) => ({ ...e, base: e })),
  };
}
export function hasChanges(change: VideoChange) {
  return (
    change.createIssues.length +
      change.updateIssues.length +
      change.deleteIssues.length +
      change.putEdges.length +
      change.removeEdges.length >
    0
  );
}
/** Client preview only. The server's Airdrie transaction remains authoritative. */
export function applyChangeLocally(
  base: VideoGraph,
  change: VideoChange,
): VideoGraph {
  const graph = clone(base),
    remove = new Set(change.deleteIssues.map((d) => d.issueId));
  graph.issues = graph.issues.filter((i) => !remove.has(i.id));
  graph.edges = graph.edges.filter(
    (e) => !remove.has(e.prerequisiteId) && !remove.has(e.dependentId),
  );
  for (const c of change.createIssues) {
    const now = new Date().toISOString();
    graph.issues.push({
      ...clone(c),
      creatorId: "local",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdByDelegationId: "local",
      updatedByDelegationId: "local",
    });
  }
  for (const u of change.updateIssues)
    graph.issues = graph.issues.map((i) =>
      i.id === u.issueId ? { ...i, ...clone(u.patch) } : i,
    );
  for (const e of change.removeEdges)
    graph.edges = graph.edges.filter((v) => edgeKey(v) !== edgeKey(e));
  for (const { edge } of change.putEdges) {
    graph.edges = graph.edges.filter((v) => edgeKey(v) !== edgeKey(edge));
    graph.edges.push(clone(edge));
  }
  return graph;
}
export function moveSegment(
  document: VideoDocument,
  issueId: string,
  layerId: string,
  startFrame: number,
): VideoDocument {
  const next = clone(document);
  next.graph.edges = next.graph.edges.filter(
    (e) => e.prerequisiteId !== issueId,
  );
  next.graph.edges.push({ prerequisiteId: issueId, dependentId: layerId });
  next.graph.issues = next.graph.issues.map((i) =>
    i.id === issueId
      ? setNodeData(i, {
          ...nodeData<SegmentData>(i),
          startFrame: Math.max(0, Math.round(startFrame)),
        })
      : i,
  );
  return next;
}
function withMarkerMap(issue: VideoIssue) {
  if (issue.kind !== "root") return issue;
  const data = nodeData<ProjectData>(issue);
  // Concurrent first inserts into an optional map must merge like later inserts.
  return data.interactionMarkers ? issue : {
    ...issue, metadata: { ...issue.metadata, video: { ...data, interactionMarkers: {} } },
  };
}

/** Reapply edits made while a save was in flight, without replacing remote edits. */
export function overlayDraft(
  submitted: VideoDocument,
  current: VideoDocument,
  acknowledged: VideoDocument,
): VideoDocument {
  const changes = diffGraph(submitted.graph, current.graph),
    next = clone(acknowledged);
  const overlay = (
    before: unknown,
    desired: unknown,
    remote: unknown,
  ): unknown => {
    if (equal(before, desired)) return remote;
    if (
      before &&
      desired &&
      remote &&
      typeof before === "object" &&
      typeof desired === "object" &&
      typeof remote === "object" &&
      !Array.isArray(before) &&
      !Array.isArray(desired) &&
      !Array.isArray(remote)
    ) {
      const output = { ...(remote as Record<string, unknown>) };
      for (const key of new Set([
        ...Object.keys(before),
        ...Object.keys(desired),
      ])) {
        if (!Object.hasOwn(desired, key)) {
          if (Object.hasOwn(before, key)) delete output[key];
        } else
          output[key] = overlay(
            (before as Record<string, unknown>)[key],
            (desired as Record<string, unknown>)[key],
            output[key],
          );
      }
      return output;
    }
    return clone(desired);
  };
  for (const u of changes.updateIssues) {
    const old = submitted.graph.issues.find((i) => i.id === u.issueId),
      wanted = current.graph.issues.find((i) => i.id === u.issueId),
      remote = next.graph.issues.find((i) => i.id === u.issueId);
    if (old && wanted && remote)
      Object.assign(remote, overlay(withMarkerMap(old), withMarkerMap(wanted), withMarkerMap(remote)));
  }
  const structural = { ...changes, updateIssues: [] };
  next.graph = applyChangeLocally(next.graph, structural);
  next.schemaVersion = graphProtocol(next.graph);
  delete next.captureRelease;
  return next;
}
