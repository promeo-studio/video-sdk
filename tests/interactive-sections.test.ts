import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import type { PlayerRef } from "../packages/renderer/src/player.js";
import { readVideoArchive } from "../packages/renderer/src/archive.js";
import { SectionPlayback, type SectionHold } from "../packages/renderer/src/section-playback.js";
import {
  addNode,
  applyChangeLocally,
  assertInteractionMarkerEdit,
  assertPublishableInteractionMarkers,
  clone,
  createDocument,
  defaultScene,
  diffGraph,
  duration,
  overlayDraft,
  parseDocument,
  projectData,
  removeNode,
  resolveInteractionMarkers,
  scenes,
  segments,
  updateNode,
  validateGraph,
  VIDEO_KINDS,
  type VideoDocument,
} from "../packages/contracts/src/index.js";
import { historyOperation } from "../packages/editor-ui/src/history.js";

test("the editable example carries an overlap stop, animation and a continuous audio track", async () => {
  const file = new URL("../examples/interactive-sections.prompthon.zip", import.meta.url);
  const {
    document: { graph },
    assets,
  } = await readVideoArchive(await readFile(file));
  const [outgoing, incoming] = scenes(graph);
  const { stops, stranded } = resolveInteractionMarkers(graph);
  assert.equal(projectData(graph).fps, 30);
  assert.deepEqual(
    stops.map((stop) => stop.frame),
    [240, 270],
  );
  assert.deepEqual(stranded, []);
  assert.equal(stops[0]?.sceneId, incoming?.issue.id);
  assert.ok(incoming!.startFrame <= 240 && outgoing!.endFrame > 240);
  const clips = segments(graph);
  assert.ok(
    clips.some(
      (clip) => clip.startFrame < 240 && clip.endFrame > 240 && Object.keys(clip.data.keyframes).length,
    ),
  );
  assert.ok(
    clips.some(
      (clip) => clip.data.type === "audio" && clip.startFrame === 0 && clip.endFrame === duration(graph),
    ),
  );
  assert.equal(assets.size, 1);
});

function mark(doc: VideoDocument, id: string, sceneId: string, localFrame: number) {
  return updateNode(doc, doc.graph.rootIssueId, {
    interactionMarkers: {
      ...projectData(doc.graph).interactionMarkers,
      [id]: { id, kind: "pause", sceneId, localFrame },
    },
  });
}

test("overlap, reordering, invalid draft anchors and publication use the scene clock", () => {
  const base = createDocument(),
    a = scenes(base.graph)[0]!.issue.id;
  const second = addNode(base, VIDEO_KINDS.scene, defaultScene("B", 1), base.graph.rootIssueId);
  const b = second.issue.id;
  const film = updateNode(second.document, a, {
    durationInFrames: 250,
    transition: { type: "fade", durationInFrames: 20 },
  });
  const doc = mark(film, "b", b, 10);
  assert.equal(resolveInteractionMarkers(doc.graph).stops[0]!.frame, 240);
  assert.equal(duration(doc.graph), duration(film.graph));
  assert.throws(() => validateGraph(mark(doc, "a", a, 240).graph), /video_marker_collision/);
  assert.throws(() => validateGraph(mark(doc, "a", a, 3.1).graph), /video_marker_invalid/);
  const reordered = updateNode(
    updateNode(doc, a, { order: 2, transition: { type: "none", durationInFrames: 0 } }),
    b,
    { order: 0 },
  );
  assert.equal(resolveInteractionMarkers(reordered.graph).stops[0]!.frame, 10);
  const trimmed = updateNode(reordered, b, { durationInFrames: 10 });
  assert.deepEqual(
    resolveInteractionMarkers(trimmed.graph).stranded.map((m) => m.id),
    ["b"],
  );
  assert.doesNotThrow(() => parseDocument(trimmed));
  assert.doesNotThrow(() => assertInteractionMarkerEdit(trimmed.graph, reordered.graph));
  assert.throws(
    () => assertPublishableInteractionMarkers(trimmed.graph),
    /video_marker_repair_required/,
  );
  assert.throws(
    () => assertInteractionMarkerEdit(mark(trimmed, "b", b, 11).graph, trimmed.graph),
    /video_marker_out_of_range/,
  );
  const orphan = removeNode(trimmed, b);
  assert.deepEqual(
    resolveInteractionMarkers(orphan.graph).stranded.map((m) => m.id),
    ["b"],
  );
  assert.doesNotThrow(() => assertPublishableInteractionMarkers(mark(orphan, "b", a, 15).graph));
});

test("first marker inserts, deletion and undo preserve another author's stop", () => {
  const base = createDocument(),
    scene = scenes(base.graph)[0]!.issue.id;
  delete projectData(base.graph).interactionMarkers;
  const local = mark(base, "local", scene, 15),
    remote = mark(base, "remote", scene, 22);
  const merged = overlayDraft(base, local, remote);
  assert.deepEqual(
    resolveInteractionMarkers(merged.graph).stops.map((m) => m.id),
    ["local", "remote"],
  );
  const undo = historyOperation({ before: base, after: local }, merged, false);
  assert.deepEqual(Object.keys(projectData(undo.submitted.graph).interactionMarkers!), ["remote"]);
  const clean = clone(merged);
  clean.graph = applyChangeLocally(merged.graph, diffGraph(merged.graph, undo.submitted.graph));
  assert.deepEqual(
    resolveInteractionMarkers(clean.graph).stops.map((m) => m.id),
    ["remote"],
  );
  assert.deepEqual(
    resolveInteractionMarkers(
      historyOperation({ before: base, after: local }, clean, true).submitted.graph,
    ).stops.map((m) => m.id),
    ["local", "remote"],
  );
});

function transport(frames: number[], end = 350) {
  let frame = 0,
    playing = false;
  let held: SectionHold | null = null;
  const holds: number[] = [];
  const listeners = new Map<string, Set<(e: { detail: { frame: number } }) => void>>();
  const emit = (event: string) => listeners.get(event)?.forEach((fn) => fn({ detail: { frame } }));
  const player = {
    getCurrentFrame: () => frame,
    isPlaying: () => playing,
    play() {
      if (!playing) {
        playing = true;
        emit("play");
      }
    },
    pause() {
      if (playing) {
        playing = false;
        emit("pause");
      }
    },
    seekTo(at: number) {
      if (at === end) emit("ended");
      frame = at;
      emit("seeked");
      emit("frameupdate");
    },
    tick(at: number) {
      frame = at;
      emit("frameupdate");
    },
    end() {
      player.pause();
      emit("ended");
    },
    addEventListener(name: string, fn: (e: { detail: { frame: number } }) => void) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name)!.add(fn);
    },
    removeEventListener(name: string, fn: (e: { detail: { frame: number } }) => void) {
      listeners.get(name)?.delete(fn);
    },
  };
  const stops = frames.map((frame) => ({
    frame,
    id: String(frame),
    localFrame: frame,
    sceneId: "a",
    kind: "pause" as const,
  }));
  const controller = new SectionPlayback(player as unknown as PlayerRef, stops, end, (value) => {
    held = value;
    if (held) holds.push(held.frame);
  });
  return { player, controller, stops, holds, held: () => held?.frame };
}

test("a dropped tick holds the earliest marker, Next plays through and Previous positions without playing", () => {
  const { player: p, controller: c, holds, held, stops } = transport([240, 241, 300]);
  p.seekTo(238);
  p.play();
  p.tick(242);
  assert.equal(p.getCurrentFrame(), 240);
  assert.equal(p.isPlaying(), false);
  c.update([...stops], 350);
  c.next();
  p.tick(240);
  p.tick(244);
  assert.deepEqual(holds, [240, 241]);
  c.previous();
  assert.equal(held(), 240);
  assert.equal(p.isPlaying(), false);
  c.previous();
  assert.equal(held(), 0);
  c.next();
  p.seekTo(270);
  p.tick(271);
  assert.equal(held(), undefined);
  p.seekTo(239);
  p.tick(241);
  assert.equal(held(), 240);
  p.seekTo(240);
  p.tick(242);
  assert.equal(held(), undefined);
  c.dispose();
  p.play();
  p.seekTo(239);
  p.tick(241);
  assert.equal(held(), undefined);
});

test("opening, terminal, manual end seeks and looping distinguish transport intent", async () => {
  const { player: p, controller: c, held } = transport([0, 345, 350]);
  p.play();
  assert.equal(held(), 0);
  c.next();
  p.tick(342);
  p.end();
  await Promise.resolve();
  assert.equal(held(), 345);
  c.next();
  p.tick(350);
  assert.equal(held(), 350);
  c.next();
  assert.equal(p.isPlaying(), false);
  p.seekTo(340);
  p.play();
  p.pause();
  p.seekTo(350);
  await Promise.resolve();
  assert.equal(held(), undefined);
  p.seekTo(337);
  p.play();
  p.tick(2);
  assert.equal(held(), 345);
  c.dispose();
});
