import test from "node:test";
import assert from "node:assert/strict";
import {
  applyChangeLocally,
  clone,
  createDocument,
  defaultSegment,
  nodeData,
  updateNode,
  VIDEO_KINDS,
  type SegmentData,
  type VideoDocument,
} from "../packages/contracts/src/index.js";
import { insertSegment } from "../packages/editor-ui/src/commands.js";
import {
  acknowledgedHistory,
  historyOperation,
  type Pending,
} from "../packages/editor-ui/src/history.js";

function fixture() {
  const empty = createDocument(),
    layer = empty.graph.issues.find((i) => i.kind === VIDEO_KINDS.layer)!,
    added = insertSegment(empty, layer.id, defaultSegment("text"));
  added.document.graph.revision = 1;
  return { before: added.document, clip: added.issue, layer };
}
function data(d: VideoDocument, id: string) {
  return nodeData<SegmentData>(d.graph.issues.find((i) => i.id === id)!);
}
test("undo keeps its certified baseline while redo preserves newer remote leaves", () => {
  const { before, clip } = fixture(),
    after = updateNode(before, clip.id, { x: 222 });
  after.graph.revision = 2;
  const remote = updateNode(after, clip.id, { y: 444 });
  remote.graph.revision = 3;
  const entry = { before, after },
    undo = historyOperation(entry, remote, false);
  assert.equal(undo.change.baseGraphRevision, 2);
  assert.equal(data(undo.submitted, clip.id).y, 444);
  const acknowledged = updateNode(undo.submitted, clip.id, { y: 555 });
  acknowledged.graph.revision = 4;
  const [past, future] = acknowledgedHistory([entry], [], undo, acknowledged);
  assert.equal(past.length, 0);
  assert.equal(data(future[0]!.after, clip.id).x, 222);
  assert.equal(data(future[0]!.after, clip.id).y, 555);
  const newer = updateNode(acknowledged, clip.id, { rotation: 15 }),
    redo = historyOperation(future[0]!, newer, true),
    redone = redo.submitted;
  assert.equal(data(redone, clip.id).x, 222);
  assert.equal(data(redone, clip.id).y, 555);
  assert.equal(data(redone, clip.id).rotation, 15);
  const [again, remaining] = acknowledgedHistory(past, future, redo, redone);
  assert.equal(again.length, 1);
  assert.equal(remaining.length, 0);
});
test("retained structural undo can be retried and redone without losing another clip's edit", () => {
  const { before, clip, layer } = fixture(),
    added = insertSegment(before, layer.id, defaultSegment("text")),
    after = added.document;
  after.graph.revision = 2;
  const remote = updateNode(after, clip.id, { text: "Another member's edit" }),
    entry = { before, after },
    retained: Pending = JSON.parse(
      JSON.stringify(historyOperation(entry, remote, false)),
    );
  assert.equal(retained.intent, "undo");
  const acknowledged = clone(remote);
  acknowledged.graph = applyChangeLocally(remote.graph, retained.change);
  assert.ok(!acknowledged.graph.issues.some((i) => i.id === added.issue.id));
  const [past, future] = acknowledgedHistory(
      [entry],
      [],
      retained,
      acknowledged,
    ),
    redo = historyOperation(future[0]!, acknowledged, true);
  assert.equal(past.length, 0);
  assert.ok(redo.submitted.graph.issues.some((i) => i.id === added.issue.id));
  assert.equal(data(redo.submitted, clip.id).text, "Another member's edit");
  assert.deepEqual(
    redo.change.createIssues.map((i) => i.id),
    [added.issue.id],
  );
});
