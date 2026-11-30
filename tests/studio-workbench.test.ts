import test from "node:test";
import assert from "node:assert/strict";
import {
  createDocument, defaultSegment, scenes, segments, updateNode, validateGraph, studioClip, updateStudioClip,
  type AssetRef, type VideoDocument,
} from "../packages/contracts/src/index.js";
import { insertSegment, splitSegment } from "../packages/editor-ui/src/commands.js";
import { addAdjustment, deleteClips, dragClips, expandCompound, freezeAt, mergeClips, putTransition, rippleTrim } from "../packages/editor-ui/src/studio-commands.js";
import { missingRenderers } from "../packages/renderer/src/index.js";

const media: AssetRef = {
  id: "a1", version: "v1", mimeType: "video/mp4", name: "Sample.mp4", size: 12,
  sha256: "0".repeat(64), durationSeconds: 10, width: 320, height: 180,
};
function clips() {
  const initial = createDocument("Workbench");
  const lane = initial.graph.issues.find(i => i.kind.endsWith(".layer"))!.id;
  const add = (d: VideoDocument, name: string, start: number, duration: number) =>
    insertSegment(d, lane, { ...defaultSegment("video"), asset: media, name, startFrame: start, durationInFrames: duration });
  const a = add(initial, "A", 0, 30);
  const b = add(a.document, "B", 30, 30);
  const c = add(b.document, "C", 60, 30);
  return { d: c.document, lane, a: a.issue.id, b: b.issue.id, c: c.issue.id };
}
const at = (d: VideoDocument, id: string) => segments(d.graph).find(s => s.issue.id === id)!;

test("clip transition uses the existing graph and follows a valid unlocked cut", () => {
  const { d, lane, a, b } = clips();
  const result = putTransition(d, [b, a], "wipe");
  const marker = at(result.document, result.issueId);
  assert.equal(marker.startFrame, 30);
  assert.equal(studioClip(marker.data).transition?.from, a);
  assert.deepEqual(missingRenderers(result.document), []);
  validateGraph(result.document.graph);
  const invalidated = dragClips(result.document, [b], b, lane, 10);
  assert.equal(at(invalidated, result.issueId), undefined);
  const locked = updateNode(d, lane, { locked: true });
  assert.throws(() => putTransition(locked, [a, b], "black"), /unlocked/);
});

test("compound clip preserves the offset of children and their immutable assets", () => {
  const { d, a, c } = clips();
  const result = mergeClips(d, [a, c]);
  const comp = at(result.document, result.issue.id);
  assert.equal(comp.data.durationInFrames, 90);
  assert.deepEqual(studioClip(comp.data).compound?.map(c => c.data.startFrame), [0, 60]);
  assert.equal(Object.values(comp.data.rendererAssets!)[0]?.sha256, media.sha256);
  validateGraph(result.document.graph);
  const expanded = expandCompound(result.document, result.issue.id);
  assert.deepEqual(expanded.selected.map(id => at(expanded.document, id).startFrame), [0, 60]);
  validateGraph(expanded.document.graph);
});

test("ripple trim moves later clips while retaining source time and freeze selects the actual source frame", () => {
  const { d, lane, a, b, c } = clips();
  const magnetic = updateNode(d, lane, { magnetic: true });
  const shortened = rippleTrim(magnetic, [a], 12, "start");
  assert.equal(at(shortened, a).startFrame, 0);
  assert.equal(at(shortened, a).data.sourceStartSeconds, 0.4);
  assert.equal(at(shortened, b).startFrame, 18);
  const ripple = deleteClips(d, [a, b], true);
  assert.equal(at(ripple, c).startFrame, 0);
  const frozen = freezeAt(d, [a], 12);
  assert.equal(at(frozen, a).data.freeze, true);
  assert.equal(at(frozen, a).data.sourceStartSeconds, 0.4);
});

test("versioned edit data survives split, import validation, and stable processed-media timing", () => {
  const { d, a } = clips();
  const data = at(d, a).data;
  const processed = updateStudioClip({ ...data, rendererAssets: { processed: media } },
    { media: { offset: 1, frames: 90, fps: 30, parameters: {}, recipe: "reverse" }, flipX: true });
  const changed = updateNode(d, a, { ...processed });
  const split = splitSegment(changed, a, 15);
  const right = segments(split.graph).find(c => c.startFrame === 15)!;
  assert.equal(studioClip(right.data).media?.offset, 1.5);
  assert.equal(studioClip(right.data).flipX, true);
  validateGraph(split.graph);
  const unavailable = updateNode(d, a, { ...processed, rendererAssets: {} });
  assert.throws(() => validateGraph(unavailable.graph), /video_studio_clip_invalid/);
  const adjustment = addAdjustment(d, scenes(d.graph)[0]!.issue.id, 10,
    [{ id: "effect", kind: "brightness", amount: 20, enabled: true }]);
  validateGraph(adjustment.document.graph);
});
