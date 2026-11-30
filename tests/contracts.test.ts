import test from "node:test";
import assert from "node:assert/strict";
import {
  createDocument,
  defaultSegment,
  defaultLayer,
  createIssue,
  addNode,
  nodeData,
  updateNode,
  duration,
  scenes,
  segments,
  VIDEO_KINDS,
  validateGraph,
  parseDocument,
  diffGraph,
  applyChangeLocally,
  overlayDraft,
  clone,
  moveSegment,
  parentId,
  referencedAssets,
  type SegmentData,
} from "../packages/contracts/src/index.js";
import {
  keyframeValue,
  animated,
  transitionStyle,
  missingRenderers,
} from "../packages/renderer/src/index.js";
import {
  insertSegment,
  splitSegment,
  moveClip,
  deleteSegments,
  detachAudio,
  addKeyframe,
} from "../packages/editor-ui/src/commands.js";
import { parseSrt, scriptCues } from "../packages/editor-ui/src/captions.js";
import { applyTemplate } from "../packages/editor-ui/src/templates.js";
function fixture() {
  let d = createDocument();
  const layer = d.graph.issues.find((i) => i.kind === VIDEO_KINDS.layer)!;
  const added = insertSegment(d, layer.id, defaultSegment("text"));
  return { document: added.document, clip: added.issue, layer };
}
test("scene clocks, overlap and global duration share one deterministic calculation", () => {
  let d = createDocument();
  const first = scenes(d.graph)[0]!,
    other = addNode(
      d,
      VIDEO_KINDS.scene,
      { ...first.data, name: "Two", order: 1, durationInFrames: 90 },
      d.graph.rootIssueId,
    );
  d = updateNode(other.document, first.issue.id, {
    transition: { type: "fade", durationInFrames: 20 },
  });
  assert.equal(scenes(d.graph)[1]!.startFrame, 220);
  assert.equal(duration(d.graph), 310);
  validateGraph(d.graph);
});
test("invalid DAG topology, time ranges and root edits are rejected", () => {
  const { document: d, clip, layer } = fixture();
  for (const change of [
    (n: any) =>
      n.graph.edges.push({ prerequisiteId: clip.id, dependentId: layer.id }),
    (n: any) =>
      n.graph.edges.push({ prerequisiteId: layer.id, dependentId: clip.id }),
    (n: any) =>
      n.graph.issues.splice(
        n.graph.issues.findIndex((i: any) => i.id === n.graph.rootIssueId),
        1,
      ),
    (n: any) =>
      (nodeData<SegmentData>(
        n.graph.issues.find((i: any) => i.id === clip.id),
      ).durationInFrames = 900),
  ]) {
    const bad = clone(d);
    change(bad);
    assert.throws(() => validateGraph(bad.graph));
  }
});
test("keyframes have stable IDs; duplicate frame positions reject", () => {
  const { document: d, clip } = fixture();
  let next = addKeyframe(d, clip.id, "x", 0);
  next = addKeyframe(next, clip.id, "x", 0);
  const data = nodeData<SegmentData>(
    next.graph.issues.find((i) => i.id === clip.id)!,
  );
  assert.equal(Object.keys(data.keyframes.x!).length, 1);
  const k = Object.values(data.keyframes.x!)[0]!;
  data.keyframes.x!.duplicate = { ...k, id: "duplicate" };
  assert.throws(() => validateGraph(next.graph));
});
test("frame interpolation has exact endpoints and supports hold and colors", () => {
  const keys = {
    a: { id: "a", frame: 0, value: 0, ease: "linear" as const },
    b: { id: "b", frame: 10, value: 100, ease: "hold" as const },
  };
  assert.equal(keyframeValue(keys, 0, 10), 0);
  assert.equal(keyframeValue(keys, 5, 10), 50);
  assert.equal(keyframeValue(keys, 10, 10), 100);
  keys.a.ease = "hold" as any;
  assert.equal(keyframeValue(keys, 9, 10), 0);
  assert.deepEqual(transitionStyle({ type: "fade", durationInFrames: 20 }, 1), {
    opacity: 1,
  });
});
test("splitting preserves source time, caption timing and exact easing anchors", () => {
  const { document: d, clip } = fixture();
  let next = updateNode(d, clip.id, {
    speed: 2,
    durationInFrames: 120,
    cues: { a: { id: "a", startFrame: 20, endFrame: 100, text: "test" } },
    keyframes: {
      x: {
        a: { id: "a", frame: 20, value: 1, ease: "linear" },
        b: { id: "b", frame: 90, value: 2, ease: "linear" },
      },
    },
  });
  next = splitSegment(next, clip.id, 60);
  validateGraph(next.graph);
  const parts = segments(next.graph).sort(
    (a, b) => a.data.startFrame - b.data.startFrame,
  );
  assert.equal(parts.length, 2);
  assert.equal(parts[1]!.data.sourceStartSeconds, 4);
  assert.equal(parts[1]!.data.startFrame, 60);
  assert.equal(Object.values(parts[1]!.data.cues)[0]!.endFrame, 40);
  assert.deepEqual(
    Object.values(parts[1]!.data.keyframes.x!).map((k) => k.frame),
    [-40, 30],
  );
  const original = nodeData<SegmentData>(
    next.graph.issues.find((i) => i.id === clip.id)!,
  );
  for (let f = 0; f < 60; f++)
    assert.equal(
      keyframeValue(parts[1]!.data.keyframes.x!, f, 0),
      keyframeValue(original.keyframes.x!, f + 60, 0),
    );
});
test("atomic move diff removes old edge, adds new edge, updates local time", () => {
  const { document: d, clip } = fixture(),
    scene = scenes(d.graph)[0]!,
    added = addNode(
      d,
      VIDEO_KINDS.layer,
      defaultLayer("Target", 1),
      scene.issue.id,
    ),
    next = moveClip(added.document, clip.id, added.issue.id, 30),
    change = diffGraph(added.document.graph, next.graph);
  assert.equal(change.removeEdges.length, 1);
  assert.equal(change.putEdges.length, 1);
  assert.equal(change.updateIssues.length, 1);
  assert.equal(
    parentId(applyChangeLocally(added.document.graph, change), clip.id),
    added.issue.id,
  );
});
test("cross-scene and global moves share local and project frame calculations", () => {
  const { document, clip } = fixture();
  const first = scenes(document.graph)[0]!;
  const second = addNode(
    document,
    VIDEO_KINDS.scene,
    { ...first.data, name: "Second", order: 1, durationInFrames: 90 },
    document.graph.rootIssueId,
  );
  const overlapping = updateNode(second.document, first.issue.id, {
    transition: { type: "fade", durationInFrames: 20 },
  });
  const target = addNode(
    overlapping,
    VIDEO_KINDS.layer,
    defaultLayer("Second layer", 1),
    second.issue.id,
  );
  const moved = moveClip(target.document, clip.id, target.issue.id, 10);
  const placement = segments(moved.graph).find((s) => s.issue.id === clip.id)!;
  assert.equal(placement.data.startFrame, 10);
  assert.equal(placement.startFrame, 230);
  assert.equal(placement.scene!.issue.id, second.issue.id);
  validateGraph(moved.graph);
  const global = addNode(
    moved,
    VIDEO_KINDS.layer,
    defaultLayer("Global", 2),
    moved.graph.rootIssueId,
  );
  const globalMove = moveClip(global.document, clip.id, global.issue.id, 300);
  const globalPlacement = segments(globalMove.graph).find(
    (s) => s.issue.id === clip.id,
  )!;
  assert.equal(globalPlacement.scene, null);
  assert.equal(globalPlacement.startFrame, 300);
  assert.equal(globalPlacement.data.startFrame, 300);
  assert.equal(
    globalMove.graph.edges.filter((e) => e.prerequisiteId === clip.id).length,
    1,
  );
  validateGraph(globalMove.graph);
});
test("editing during a save preserves acknowledged remote leaves", () => {
  const { document: d, clip } = fixture(),
    submitted = updateNode(d, clip.id, { x: 300 }),
    current = updateNode(submitted, clip.id, { y: 400 }),
    ack = updateNode(submitted, clip.id, { color: "#fa7733" });
  ack.graph.revision = 4;
  const result = overlayDraft(submitted, current, ack),
    data = nodeData<SegmentData>(
      result.graph.issues.find((i) => i.id === clip.id)!,
    );
  assert.equal(data.x, 300);
  assert.equal(data.y, 400);
  assert.equal(data.color, "#fa7733");
  assert.equal(result.graph.revision, 4);
});
test("magnetic delete closes only later clips in the same layer", () => {
  const { document: d, clip, layer } = fixture();
  let next = updateNode(d, layer.id, { magnetic: true });
  next = insertSegment(next, layer.id, {
    ...defaultSegment("text"),
    startFrame: 150,
  }).document;
  next = deleteSegments(next, [clip.id]);
  validateGraph(next.graph);
  assert.equal(segments(next.graph)[0]!.data.startFrame, 0);
});
test("locked layers resist mutating editing commands", () => {
  const { document: d, clip, layer } = fixture();
  const next = updateNode(d, layer.id, { locked: true });
  assert.equal(segments(deleteSegments(next, [clip.id]).graph).length, 1);
});
test("SRT decimal separators and script cues preserve integer local frames", () => {
  const cues = parseSrt(
      "1\n00:00:01,000 --> 00:00:02,500\nHello\n\n2\n00:00:02.500 --> 00:00:03.000\nWorld",
      30,
    ),
    values = Object.values(cues);
  assert.equal(values[0]!.startFrame, 30);
  assert.equal(values[0]!.endFrame, 75);
  assert.equal(values[1]!.endFrame, 90);
  assert.throws(() => parseSrt("no cues", 30));
  const scripted = Object.values(scriptCues("hello\nworld", 30, 90));
  assert.equal(scripted.at(-1)!.endFrame, 90);
});
for (const template of ["chart", "explain", "logo", "showcase"])
  test(`original ${template} template is fully editable validated data`, () => {
    const d = createDocument(),
      next = applyTemplate(d, scenes(d.graph)[0]!.issue.id, template);
    validateGraph(next.graph);
    assert.ok(segments(next.graph).length > 1);
    assert.equal(missingRenderers(next).length, 0);
  });
test("unknown renderer versions are explicit and require installed registries", () => {
  const { document: d, clip } = fixture(),
    next = updateNode(d, clip.id, {
      renderer: { id: "unknown", version: "3.2.1" },
    });
  assert.deepEqual(missingRenderers(next), ["unknown@3.2.1"]);
  assert.deepEqual(missingRenderers(next, { "unknown@3.2.1": () => null }), []);
});
test("prototype properties, nonfinite values, future protocol and unsupported versions reject", () => {
  assert.throws(() => parseDocument({ ...createDocument(), schemaVersion: 2 }));
  assert.throws(() =>
    parseDocument(JSON.parse('{"schemaVersion":1,"__proto__":{"danger":1}}')),
  );
  const d = createDocument();
  (d.graph.issues[0]!.metadata.video as any).fps = NaN;
  assert.throws(() => parseDocument(d));
});
test("custom renderer assets join pinned references independently of source files", () => {
  const { document: d, clip } = fixture(),
    a = {
      id: "file",
      version: "1",
      sha256: "a".repeat(64),
      name: "x.png",
      mimeType: "image/png",
      size: 1,
    },
    next = updateNode(d, clip.id, { rendererAssets: { x: a } });
  assert.deepEqual(referencedAssets(next.graph), [a]);
});

test("undo and redo retain remotely merged leaves in the acknowledged transaction", () => {
  const { document: base, clip } = fixture(),
    submitted = updateNode(base, clip.id, { x: 222 }),
    ack = updateNode(submitted, clip.id, { y: 444 });
  const undoTarget = overlayDraft(submitted, base, ack),
    undoData = nodeData<SegmentData>(
      undoTarget.graph.issues.find((i) => i.id === clip.id)!,
    );
  assert.equal(undoData.x, 160);
  assert.equal(undoData.y, 444);
  const later = updateNode(undoTarget, clip.id, { color: "#123456" }),
    redoTarget = overlayDraft(undoTarget, ack, later),
    redoData = nodeData<SegmentData>(
      redoTarget.graph.issues.find((i) => i.id === clip.id)!,
    );
  assert.equal(redoData.x, 222);
  assert.equal(redoData.y, 444);
  assert.equal(redoData.color, "#123456");
});

test("invalid renderer identities and unsafe animated property values fail validation", () => {
  const { document: d, clip } = fixture();
  const bad = clone(d);
  delete (bad as any).renderer;
  assert.throws(() => parseDocument(bad));
  for (const [property, value] of [
    ["opacity", 2],
    ["width", -1],
    ["x", "red"],
    ["asset.id", "replacement"],
    ["color", "url(https://example.invalid)"],
  ]) {
    assert.throws(() =>
      parseDocument(
        updateNode(d, clip.id, {
          keyframes: {
            [property as string]: {
              key: {
                id: "key",
                frame: 0,
                value: value as number | string,
                ease: "linear",
              },
            },
          },
        }),
      ),
    );
  }
});
