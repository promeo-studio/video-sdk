import assert from "node:assert/strict";
import test from "node:test";
import { applyLocalChange } from "../packages/studio-core/src/changes.js";
import { diffGraph, overlayDraft } from "../packages/contracts/src/index.js";
import { createHash } from "node:crypto";
import {
  captureDefinitions,
  captureField,
  copyCaptureBlock,
  createDocument,
  defaultCapturePolicy,
  enableCapture,
  gradeCapture,
  parseDocument,
  projectData,
  requiresLogin,
  scenes,
  updateNode,
  validResponse,
  graphProtocol,
  type SheetBlock,
} from "../packages/contracts/src/index.js";
import {
  encodeVideoArchive,
  readVideoArchive,
  repackVideoArchive,
  capturePackageHash,
} from "../packages/encoder/src/index.js";
import {
  captureBatches,
  restoredValue,
} from "../packages/player/src/capture-store.js";
import { finishReviews } from "../packages/player/src/capture-session.js";
import {
  initialProgress,
  completion,
} from "../packages/player/src/scene-progress.js";

function fixture() {
  const doc = createDocument("Workshop");
  const blocks: SheetBlock[] = [
    {
      blockId: "vote",
      prototypeId: "survey_single_choice",
      schemaVersion: 1,
      preset: {
        question: "Where?",
        options: ["Online", "Onsite"],
        correctIndex: 0,
      },
    },
    {
      blockId: "practice",
      prototypeId: "survey_yes_no",
      schemaVersion: 1,
      preset: { question: "Ready?", correctIndex: 0 },
    },
    {
      blockId: "repeat",
      prototypeId: "quiz_multi_choice",
      schemaVersion: 1,
      preset: {
        question: "Select two",
        options: ["A", "B", "C"],
        correctIndices: [0, 2],
      },
    },
    {
      blockId: "why",
      prototypeId: "long_text_input",
      schemaVersion: 1,
      preset: { label: "Notes", required: false },
    },
  ];
  const legacy = updateNode(doc, scenes(doc.graph)[0]!.issue.id, {
    durationInFrames: 0,
    sheet: { sheetId: "workshop", revision: 1, blocks },
    completionRequirements: ["all-required-captures"],
  });
  const next = enableCapture(legacy, {
    ...defaultCapturePolicy,
    capture: "Anonymous",
    reveal: "OnProjectComplete",
  });
  const page = scenes(next.graph)[0]!.data;
  const fields = page.sheet!.blocks.map((b) => captureField(b)!);
  fields[1]!.overrides = { capture: "Local", reveal: "OnPageComplete" };
  fields[2]!.overrides = {
    capture: "Identified",
    reveal: "Never",
    resubmission: "Multiple",
  };
  fields[3]!.overrides = { capture: "Inherit" };
  return { legacy, next, page, fields };
}
test("legacy yes/no index 0 migrates once, reorder preserves identity and copies remap keys", () => {
  const { legacy, next, page, fields } = fixture();
  assert.equal(graphProtocol(legacy.graph), 2);
  assert.equal(requiresLogin(scenes(legacy.graph)[0]!.data), true);
  assert.equal(graphProtocol(next.graph), 3);
  assert.equal(requiresLogin(page), false);
  assert.equal(
    fields[1]!.answerKey!.correctOptionIds[0],
    fields[1]!.optionOrder[0],
  );
  fields[0]!.optionOrder.reverse();
  const [vote] = captureDefinitions(next.graph);
  assert.equal(vote!.optionsById[vote!.correctOptionIds[0]!], "Online");
  assert.equal(vote!.correctOptionIds[0], vote!.optionOrder[1]);
  assert.deepEqual(enableCapture(next), next);
  const copy = captureField(copyCaptureBlock(page.sheet!.blocks[0]!))!;
  assert.notEqual(copy.questionId, vote!.questionId);
  assert.notEqual(copy.optionOrder[1], vote!.optionOrder[1]);
  assert.equal(copy.answerKey!.correctOptionIds[0], copy.optionOrder[1]);
  fields[1]!.questionId = fields[0]!.questionId;
  assert.throws(() => parseDocument(next), {
    code: "video_question_id_invalid",
  });
});
test("v3 archive is reproducible and bound to actual bytes, repacked edits are drafts", async () => {
  const { next } = fixture();
  next.captureRelease = {
    id: crypto.randomUUID(),
    version: 2,
    modes: ["Anonymous", "Identified"],
  };
  const build = async () =>
    Buffer.from(
      await (
        await encodeVideoArchive(next, () => {
          throw Error("unexpected asset");
        })
      ).arrayBuffer(),
    );
  const bytes = await build(),
    archive = await readVideoArchive(bytes);
  assert.deepEqual(bytes, await build());
  assert.deepEqual(archive.document, next);
  assert.equal(
    capturePackageHash(archive.document),
    createHash("sha256").update(bytes).digest("hex"),
  );
  const draft = await readVideoArchive(await repackVideoArchive(archive));
  assert.equal(draft.document.captureRelease, undefined);
  assert.deepEqual(
    captureDefinitions(draft.document.graph),
    captureDefinitions(next.graph),
  );
});
test("only explicit archived choices get queued, answers hidden until policy allows", () => {
  const { next, page, fields } = fixture(),
    state = initialProgress();
  const defs = captureDefinitions(next.graph, ["nested"]);
  const correct = fields[2]!.answerKey!.correctOptionIds;
  assert.equal(gradeCapture(correct, [...correct].reverse()), true);
  assert.equal(gradeCapture(correct, correct.slice(0, 1)), false);
  assert.equal(gradeCapture([], correct), null);
  assert.equal(validResponse(defs[2]!, [correct[0]!, correct[0]!]), false);
  assert.equal(validResponse(defs[0]!, 0), false);
  assert.equal(completion(page, false, state).ready, false);
  state.answers.set("vote", fields[0]!.optionOrder[0]!);
  state.answers.set("practice", fields[1]!.optionOrder[1]!);
  state.answers.set("repeat", correct);
  assert.equal(completion(page, false, state).ready, true);
  const batches = captureBatches(
    defs,
    state.answers,
    state.revealed,
    "owner",
    "bound",
  );
  assert.equal(batches.length, 2);
  assert.equal(batches[0]!.mode, "Anonymous");
  assert.equal(batches[0]!.expectedActor, undefined);
  assert.deepEqual(Object.keys(batches[0]!.answersById), [
    fields[0]!.questionId,
  ]);
  assert.equal(batches[1]!.expectedActor, "owner");
  assert.deepEqual(batches[1]!.instancePath, ["nested"]);
  const records = batches.map((request) => ({ scope: "page", request }));
  assert.equal(restoredValue(defs[2]!, records, [], "other"), undefined);
  assert.deepEqual(restoredValue(defs[2]!, records, [], "owner"), correct);
  assert.equal(
    restoredValue(
      captureDefinitions(next.graph, ["other"])[0]!,
      records,
      [],
      null,
    ),
    undefined,
  );
  assert.equal(finishReviews(page.sheet!.blocks, next, state), true);
  assert.deepEqual([...state.revealed], ["practice"]);
  assert.deepEqual([...state.reviews.keys()], ["vote", "practice"]);
  assert.equal(finishReviews(page.sheet!.blocks, next, state), false);
  state.resubmit.add("practice");
  assert.equal(finishReviews(page.sheet!.blocks, next, state), true);
  state.revealed.add("vote");
  const repeat = captureBatches([defs[0]!], state.answers, state.revealed)[0]!;
  assert.notEqual(repeat.requestId, batches[0]!.requestId);
  assert.equal(repeat.answersById[fields[0]!.questionId]!.afterReveal, true);
  projectData(next.graph).captureDefaults!.capture = "Local";
  assert.equal(captureDefinitions(next.graph)[3]!.capture, "Local");
});
test("local graph save and a pending edit spanning a protocol upgrade preserve schema", () => {
  const { legacy, next } = fixture();
  const result = applyLocalChange(legacy, diffGraph(legacy.graph, next.graph));
  assert.equal(result.schemaVersion, 3);
  assert.deepEqual(
    captureDefinitions(result.graph),
    captureDefinitions(next.graph),
  );
  assert.equal(overlayDraft(legacy, next, legacy).schemaVersion, 3);
  assert.equal(overlayDraft(next, legacy, next).schemaVersion, 2);
});
