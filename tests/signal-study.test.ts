import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import {
  assertLayerPlacement, overlappingLayerSegmentIds, parentId, parseDocument,
  scenes, segments, updateNode,
} from "../packages/contracts/src/index.js";
import { separateLegacySignalStudyCaptions } from "../examples/editor/signal-study-draft.js";

async function sample() {
  const archive = await readFile(new URL("../examples/signal-study.prompthon.zip", import.meta.url));
  return parseDocument(JSON.parse(strFromU8(unzipSync(archive)["document.json"]!)));
}

test("the Signal Study archive places simultaneous titles and captions on separate Layers", async () => {
  const document = await sample();
  assertLayerPlacement(document.graph);
  const placements = segments(document.graph);
  const titles = placements.filter(clip => clip.layerData.name === "Typography");
  const captions = placements.filter(clip => clip.layerData.name === "Captions");
  for (const clips of [titles, captions])
    assert.deepEqual(clips.map(clip => [clip.startFrame, clip.endFrame]).sort((a, b) => a[0]! - b[0]!),
      [[0, 120], [120, 240], [240, 360]]);
  assert.ok(captions.every(clip => clip.data.name === "Caption"));
  assert.equal(separateLegacySignalStudyCaptions(document), document);
});

test("legacy Signal Study draft repair keeps edited Segment data and separates intersecting captions", async () => {
  const document = await sample();
  const placements = segments(document.graph);
  const currentTypography = placements.find(clip => clip.layerData.name === "Typography")!.layer.id;
  const typography = "836cd611-1caf-4758-8e81-03352a891728";
  const captions = placements.filter(clip => clip.layerData.name === "Captions").sort((a, b) => a.startFrame - b.startFrame);
  const ids = [
    "1e271455-b9bb-45d5-af5a-4b1f586ab57e",
    "97fe21dc-2bfb-4423-bb00-536632f6ea18",
    "aaf8de9b-a286-4c54-8594-780e3d0a8823",
  ];
  const remapped = new Map([[currentTypography, typography], ...captions.map((clip, index) => [clip.issue.id, ids[index]!] as const)]);
  const legacyId = (id: string) => remapped.get(id) ?? id;
  const captionLayer = captions[0]!.layer.id;
  const legacy = {
    ...document,
    graph: {
      ...document.graph,
      issues: document.graph.issues.filter(issue => issue.id !== captionLayer)
        .map(issue => ({ ...issue, id: legacyId(issue.id), path: legacyId(issue.id) })),
      edges: document.graph.edges.filter(edge => edge.prerequisiteId !== captionLayer)
        .map(edge => ({
          ...edge,
          prerequisiteId: legacyId(edge.prerequisiteId),
          dependentId: edge.dependentId === captionLayer ? typography : legacyId(edge.dependentId),
        })),
    },
  };
  const edited = updateNode(
    updateNode(legacy, scenes(legacy.graph)[0]!.issue.id, { durationInFrames: 420 }),
    ids[1]!,
    { startFrame: 105, durationInFrames: 160, text: "Edited locally" },
  );
  assert.equal(overlappingLayerSegmentIds(edited.graph).size, 6);
  const repaired = separateLegacySignalStudyCaptions(edited);
  assertLayerPlacement(repaired.graph);
  assert.deepEqual(repaired.graph.issues.slice(0, edited.graph.issues.length), edited.graph.issues);
  const layers = ids.map(id => parentId(repaired.graph, id));
  assert.ok(layers.every(layer => layer !== typography));
  assert.equal(new Set(layers).size, 2);
  assert.equal(separateLegacySignalStudyCaptions(repaired), repaired);
  const copied = { ...edited, projectId: "another-project" };
  assert.equal(separateLegacySignalStudyCaptions(copied), copied);
});
