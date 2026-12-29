import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  captureField,
  createDocument,
  enableCapture,
  projectData,
  scenes,
  updateNode,
} from "../packages/contracts/src/index.js";
import { createSQLitePlaybackProgressStore } from "../packages/player/src/progress-sqlite.js";
import { createPlaybackProgressSession } from "../packages/player/src/progress-session.js";
import {
  resumeFrame,
  type PlaybackProgress,
  type PlaybackProgressStore,
} from "../packages/player/src/progress.js";
import {
  restoreSceneProgress,
  saveSceneProgress,
  sceneResumeMetadata,
} from "../packages/player/src/scene-resume.js";
import { initialProgress } from "../packages/player/src/scene-progress.js";

const key = { projectId: "project", scope: "viewer" };
const page = ["project", "scene"];
function checkpoint(frame: number, updatedAt = 10): PlaybackProgress {
  return {
    schemaVersion: 1,
    checkpointId: "checkpoint-" + frame,
    revision: "release",
    updatedAt,
    cursor: page,
    pages: [{ path: page, frame, fps: 30, mediaRevision: "video" }],
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { resolve, promise };
}

test("SQLite reopens exact frame and scopes progress without accepting an older write", async () => {
  const dir = await mkdtemp(join(tmpdir(), "promeo-progress-"));
  const filename = join(dir, "progress.sqlite");
  try {
    const first = createSQLitePlaybackProgressStore(filename);
    await first.save(key, checkpoint(245, 20));
    await first.save(key, checkpoint(15, 10));
    await assert.rejects(first.save({ projectId: "another" }, checkpoint(15)));
    first.close();
    const second = createSQLitePlaybackProgressStore(filename);
    try {
      assert.deepEqual(await second.load(key), checkpoint(245, 20));
      assert.equal(await second.load({ ...key, scope: "other viewer" }), null);
    } finally {
      second.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("local saves drain while remote sync is pending, and remote only starts after a write", async () => {
  const canWrite = deferred<void>(),
    canSync = deferred<void>(),
    started = deferred<void>();
  const pushed: number[] = [],
    saved: number[] = [];
  let frame = 0;
  const store: PlaybackProgressStore = {
    async load() {
      return null;
    },
    async save(_key, value) {
      await canWrite.promise;
      saved.push(value.pages[0]!.frame);
    },
  };
  const progress = createPlaybackProgressSession(
    key,
    "release",
    store,
    {
      progressSync: {
        async push(_key, value) {
          pushed.push(value.pages[0]!.frame);
          started.resolve();
          await canSync.promise;
        },
      },
    },
    () => checkpoint(frame),
    () => {},
  );
  try {
    await progress.start();
    frame = 91;
    progress.changed();
    const flushing = progress.flush();
    assert.deepEqual(saved, []);
    assert.deepEqual(pushed, []);
    canWrite.resolve();
    await flushing;
    await started.promise;
    frame = 118;
    progress.changed();
    await progress.flush();
    assert.deepEqual(saved, [91, 118]);
    assert.deepEqual(pushed, [91]);
    canSync.resolve();
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.deepEqual(pushed, [91, 118]);
  } finally {
    progress.close();
  }
});

test("late local or remote checkpoints do not move the player after interaction", async () => {
  const load = deferred<PlaybackProgress>();
  const pull = deferred<PlaybackProgress>();
  const shown: number[] = [];
  const progress = createPlaybackProgressSession(
    key,
    "release",
    {
      load: () => load.promise,
      async save() {},
    },
    {
      progressSync: { pull: () => pull.promise, async push() {} },
    },
    () => null,
    (saved) => shown.push(saved.pages[0]!.frame),
  );
  try {
    const reading = progress.start();
    progress.touch();
    load.resolve(checkpoint(95, 10));
    pull.resolve(checkpoint(145, 20));
    await reading;
    assert.deepEqual(shown, []);
  } finally {
    progress.close();
  }
});

test("an idle player may restore a newer remote checkpoint after local hydration", async () => {
  const written: number[] = [],
    shown: number[] = [];
  const progress = createPlaybackProgressSession(
    key,
    "release",
    {
      async load() {
        return checkpoint(25, 10);
      },
      async save(_key, value) {
        written.push(value.pages[0]!.frame);
      },
    },
    {
      progressSync: {
        async pull() {
          return checkpoint(74, 20);
        },
        async push() {
          throw Error("No echo expected");
        },
      },
    },
    () => null,
    (saved) => shown.push(saved.pages[0]!.frame),
  );
  try {
    await progress.start();
    assert.deepEqual(shown, [25, 74]);
    assert.deepEqual(written, [74]);
  } finally {
    progress.close();
  }
});

test("version changes restore unchanged questions by ID and translate the saved frame rate", () => {
  let doc = createDocument("Practice");
  const sceneId = scenes(doc.graph)[0]!.issue.id;
  doc = enableCapture(
    updateNode(doc, sceneId, {
      durationInFrames: 0,
      sheet: {
        sheetId: "sheet",
        revision: 1,
        blocks: [
          {
            blockId: "field",
            prototypeId: "survey_yes_no",
            schemaVersion: 1,
            preset: { question: "Continue?", correctIndex: 0 },
          },
        ],
      },
    }),
  );
  const scene = scenes(doc.graph)[0]!;
  const field = captureField(scene.data.sheet!.blocks[0]!)!;
  const answer = field.optionOrder[0]!;
  const state = initialProgress();
  state.answers.set("field", answer);
  state.committed.set("field", answer);
  state.passed = true;
  const saved = saveSceneProgress(
    scene,
    sceneResumeMetadata(doc),
    [doc.projectId, sceneId],
    state,
  );
  field.optionOrder.reverse();
  projectData(doc.graph).fps = 60;
  const restored = restoreSceneProgress(saved, scene, sceneResumeMetadata(doc));
  assert.equal(restored.answers.get("field"), answer);
  assert.equal(restored.committed.get("field"), answer);
  assert.equal(restored.passed, true);
  scene.data.sheet!.blocks[0]!.preset.question = "Change your selection?";
  assert.equal(
    restoreSceneProgress(saved, scene, sceneResumeMetadata(doc)).answers.size,
    0,
  );
  assert.equal(resumeFrame({ frame: 225, fps: 30 }, 60, 800), 450);
  assert.equal(resumeFrame({ frame: 225, fps: 30 }, 60, 200), 199);
});

test("an unopened checkpoint is pulled when connectivity returns", async () => {
  let offline = true;
  const frames: number[] = [];
  const progress = createPlaybackProgressSession(
    key,
    "release",
    {
      async load() {
        return null;
      },
      async save() {},
    },
    {
      progressSync: {
        async pull() {
          if (offline) throw new Error("offline");
          return checkpoint(83, 20);
        },
        async push() {},
      },
    },
    () => null,
    (saved) => frames.push(saved.pages[0]!.frame),
  );
  try {
    await progress.start();
    assert.deepEqual(frames, []);
    offline = false;
    await progress.online();
    assert.deepEqual(frames, [83]);
  } finally {
    progress.close();
  }
});
