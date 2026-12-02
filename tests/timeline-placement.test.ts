import assert from "node:assert/strict";
import test from "node:test";
import {
  addNode, assertLayerPlacement, createDocument, defaultLayer, defaultSegment, diffGraph, findLayerPlacementConflict,
  nodeData, overlappingLayerSegmentIds, parentId, parseDocument, scenes, updateNode, updateStudioClip,
  VIDEO_KINDS, VideoLayerOverlapError, type SegmentData, type VideoDocument,
} from "../packages/contracts/dist/index.js";
import { reorderLayer, timelineLayers } from "../packages/editor-ui/src/layer-order.js";

function fixture() {
  const document = createDocument("Layer placement");
  const scene = scenes(document.graph)[0]!.issue.id;
  const layer = timelineLayers(document.graph)[0]!.id;
  const add = (source: VideoDocument, track: string, start: number, durationInFrames: number, type: SegmentData["type"] = "text") =>
    addNode(source, VIDEO_KINDS.segment, { ...defaultSegment(type), startFrame: start, durationInFrames }, track);
  return { document, scene, layer, add };
}

test("half-open Segment ranges allow contact and overlap across Layers", () => {
  const { document, scene, layer, add } = fixture();
  const a = add(document, layer, 0, 30);
  const b = add(a.document, layer, 30, 20);
  const c = addNode(b.document, VIDEO_KINDS.layer, defaultLayer("Overlay", 1), scene);
  const next = add(c.document, c.issue.id, 20, 20);
  assert.doesNotThrow(() => assertLayerPlacement(next.document.graph));
  const bad = updateNode(next.document, b.issue.id, { startFrame: 29 });
  const conflict = findLayerPlacementConflict(bad.graph, next.document.graph);
  assert.equal(conflict?.layerId, layer);
  assert.deepEqual(new Set(conflict?.segmentIds), new Set([a.issue.id, b.issue.id]));
  assert.deepEqual([conflict?.startFrame, conflict?.endFrame], [29, 30]);
  assert.throws(() => assertLayerPlacement(bad.graph, next.document.graph), VideoLayerOverlapError);
});

test("historical intersections stay readable and can only shrink or clear", () => {
  const { document, scene, layer, add } = fixture();
  const a = add(document, layer, 0, 50);
  const b = add(a.document, layer, 30, 40);
  const legacy = b.document;
  assert.deepEqual(overlappingLayerSegmentIds(legacy.graph), new Set([a.issue.id, b.issue.id]));
  assert.doesNotThrow(() => parseDocument(legacy));
  assert.doesNotThrow(() => assertLayerPlacement(updateNode(legacy, b.issue.id, { name: "Renamed" }).graph, legacy.graph));
  const smaller = updateNode(legacy, b.issue.id, { startFrame: 40 });
  assert.doesNotThrow(() => assertLayerPlacement(smaller.graph, legacy.graph));
  assert.throws(() => assertLayerPlacement(legacy.graph, smaller.graph), VideoLayerOverlapError);
  const repaired = updateNode(smaller, b.issue.id, { startFrame: 50 });
  assert.doesNotThrow(() => assertLayerPlacement(repaired.graph, smaller.graph));
  assert.equal(overlappingLayerSegmentIds(repaired.graph).size, 0);
  const other = addNode(legacy, VIDEO_KINDS.layer, defaultLayer("Overlay", 1), scene);
  const moved = { ...other.document.graph, edges: other.document.graph.edges.map(edge =>
    [a.issue.id, b.issue.id].includes(edge.prerequisiteId) ? { ...edge, dependentId: other.issue.id } : edge) };
  assert.throws(() => assertLayerPlacement(moved, legacy.graph), VideoLayerOverlapError);
});

test("clip transition marker may cover its incoming Segment at the cut", () => {
  const { document, layer, add } = fixture();
  const a = add(document, layer, 0, 40, "image");
  const b = add(a.document, layer, 40, 40, "image");
  const data = updateStudioClip({ ...defaultSegment("custom"), startFrame: 40, durationInFrames: 12 },
    { transition: { from: a.issue.id, to: b.issue.id, kind: "wipe" } });
  const marker = addNode(b.document, VIDEO_KINDS.segment, data, layer);
  assert.doesNotThrow(() => assertLayerPlacement(marker.document.graph));
  assert.equal(overlappingLayerSegmentIds(marker.document.graph).size, 0);
  const wrongCut = updateNode(marker.document, marker.issue.id, { startFrame: 41 });
  assert.throws(() => assertLayerPlacement(wrongCut.graph, marker.document.graph), VideoLayerOverlapError);
  const duplicate = addNode(marker.document, VIDEO_KINDS.segment, data, layer);
  assert.throws(() => assertLayerPlacement(duplicate.document.graph, marker.document.graph), VideoLayerOverlapError);
});

test("Layer order changes sibling positions in one diff and keeps clip timing", () => {
  const { document, scene, layer, add } = fixture();
  const a = add(document, layer, 12, 20);
  const globalLayer = addNode(a.document, VIDEO_KINDS.layer, defaultLayer("Global", 1), document.graph.rootIssueId);
  const top = addNode(globalLayer.document, VIDEO_KINDS.layer, defaultLayer("Top", 2), scene);
  const before = top.document;
  const reordered = reorderLayer(before, { source: layer, target: top.issue.id, side: "before" });
  assert.deepEqual(timelineLayers(reordered.graph).map(i => i.id), [layer, globalLayer.issue.id, top.issue.id]);
  assert.deepEqual(diffGraph(before.graph, reordered.graph).updateIssues.map(issue => issue.issueId).sort(), [layer, top.issue.id].sort());
  assert.equal(parentId(reordered.graph, a.issue.id), layer);
  assert.equal(nodeData<SegmentData>(reordered.graph.issues.find(issue => issue.id === a.issue.id)!).startFrame, 12);
  assert.equal(reorderLayer(before, { source: layer, target: globalLayer.issue.id, side: "before" }), before);
});
