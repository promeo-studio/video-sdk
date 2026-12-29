import {
  assertLayerPlacement, createIssue, defaultLayer, nodeData, overlappingLayerSegmentIds,
  parentId, parseDocument, VIDEO_KINDS, type LayerData, type SegmentData,
  type VideoDocument, type VideoIssue,
} from "@prompthon/promeo-contracts";
import { studioStore } from "../../packages/editor-ui/src/storage.js";

const projectId = "promeo-signal-study";
const typographyId = "836cd611-1caf-4758-8e81-03352a891728";
const originalCaptions = new Set([
  "1e271455-b9bb-45d5-af5a-4b1f586ab57e",
  "97fe21dc-2bfb-4423-bb00-536632f6ea18",
  "aaf8de9b-a286-4c54-8594-780e3d0a8823",
]);

export function separateLegacySignalStudyCaptions(document: VideoDocument): VideoDocument {
  if (document.projectId !== projectId || document.teamId !== null) return document;

  const graph = document.graph;
  const typography = graph.issues.find(issue => issue.id === typographyId && issue.kind === VIDEO_KINDS.layer);
  const owner = typography && parentId(graph, typography.id);
  if (!typography || !owner) return document;

  const conflicting = overlappingLayerSegmentIds(graph);
  const clips = graph.issues
    .filter(issue => issue.kind === VIDEO_KINDS.segment &&
      originalCaptions.has(issue.id) && conflicting.has(issue.id) && parentId(graph, issue.id) === typographyId)
    .map(issue => ({ id: issue.id, data: nodeData<SegmentData>(issue) }))
    .filter(clip => clip.data.type === "text")
    .sort((a, b) => a.data.startFrame - b.data.startFrame || a.id.localeCompare(b.id));
  if (!clips.length) return document;

  const { order, visible, locked, muted, magnetic } = nodeData<LayerData>(typography);
  const nextOrder = graph.issues
    .filter(issue => issue.kind === VIDEO_KINDS.layer)
    .map(issue => nodeData<LayerData>(issue).order)
    .reduce((next, value) => value > order ? Math.min(next, value) : next, order + 1);
  const gap = (nextOrder - order) / (clips.length + 1);
  const lanes: { issue: VideoIssue; end: number }[] = [];
  const destinations = new Map<string, string>();

  for (const { id, data } of clips) {
    let lane = lanes.find(item => item.end <= data.startFrame);
    if (!lane) {
      const position = lanes.length + 1;
      const name = position === 1 ? "Captions" : "Captions " + position;
      const layer = {
        ...defaultLayer(name, order + gap * position), visible, locked, muted, magnetic,
      };
      lane = { issue: createIssue(VIDEO_KINDS.layer, layer), end: 0 };
      lanes.push(lane);
    }
    lane.end = data.startFrame + data.durationInFrames;
    destinations.set(id, lane.issue.id);
  }

  const next = {
    ...graph,
    issues: [...graph.issues, ...lanes.map(lane => lane.issue)],
    edges: [
      ...graph.edges.map(edge => {
        const layerId = destinations.get(edge.prerequisiteId);
        return layerId ? { ...edge, dependentId: layerId } : edge;
      }),
      ...lanes.map(({ issue }) => ({ prerequisiteId: issue.id, dependentId: owner })),
    ],
  };
  assertLayerPlacement(next, graph);
  return { ...document, graph: next };
}

export async function upgradeSignalStudyDraft() {
  const db = await studioStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("documents", "readwrite");
      const store = transaction.objectStore("documents");
      const key = "local:" + projectId;
      const lookup = store.get(key);
      lookup.onsuccess = () => {
        const saved = lookup.result;
        if (saved?.document?.projectId !== projectId) return;
        try {
          const previous = parseDocument(saved.document);
          const repaired = separateLegacySignalStudyCaptions(previous);
          if (repaired !== previous)
            store.put({ ...saved, document: repaired, base: repaired, pending: null }, key);
        } catch (error) {
          transaction.abort();
          reject(error);
        }
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("Could not update the Signal Study draft."));
    });
  } finally {
    db.close();
  }
}
