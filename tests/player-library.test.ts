import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { zipSync, strToU8 } from "fflate";
import {
  createDocument, addNode, defaultSegment, children, scenes, VIDEO_KINDS,
  type AssetRef,
} from "../packages/contracts/src/index.js";
import { VideoArchiveSession } from "../packages/player/src/session.js";

function fixture(name: string) {
  let document = createDocument(name);
  const scene = scenes(document.graph)[0]!;
  const layer = children(document.graph, scene.issue.id, VIDEO_KINDS.layer)[0]!;
  const bytes = strToU8(name);
  const asset: AssetRef = {
    id: randomUUID(), version: randomUUID(), name: "fixture.png",
    mimeType: "image/png", size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  document = addNode(document, VIDEO_KINDS.segment,
    { ...defaultSegment("image"), asset }, layer.id).document;
  return {
    document, asset,
    zip: zipSync({ "document.json": strToU8(JSON.stringify(document)),
      [`assets/${asset.id}/${asset.version}`]: bytes }),
  };
}

function delayedBlob(bytes: Uint8Array) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  class DelayedBlob extends Blob {
    override async arrayBuffer() {
      await gate;
      return super.arrayBuffer();
    }
  }
  return { blob: new DelayedBlob([Uint8Array.from(bytes).buffer]), release };
}

test("player sessions release replaced and closed media; snapshots and subscriptions are stable", async () => {
  const session = new VideoArchiveSession();
  const events: string[] = [];
  const unsubscribe = session.subscribe(() => events.push(session.getSnapshot().status));
  assert.equal(session.getSnapshot(), session.getSnapshot());
  const a = fixture("First"), b = fixture("Second");
  const first = await session.open(a.zip);
  const url = first!.playback.resolveAsset(a.asset);
  assert.equal((await fetch(url)).ok, true);
  const second = await session.open(new Blob([Uint8Array.from(b.zip).buffer]));
  assert.equal(second!.playback.document.projectId, b.document.projectId);
  await assert.rejects(fetch(url));
  assert.throws(() => first!.playback.resolveAsset(a.asset), /Asset unavailable/);
  session.close();
  assert.throws(() => second!.playback.resolveAsset(b.asset), /Asset unavailable/);
  assert.deepEqual(events, ["loading", "ready", "loading", "ready", "idle"]);
  unsubscribe();
  session.close();
  assert.equal(events.length, 5);
});

test("a late older read cannot replace a newer package", async () => {
  const session = new VideoArchiveSession();
  const a = fixture("Slow"), b = fixture("Newer");
  const slow = delayedBlob(a.zip);
  const first = session.open(slow.blob);
  const latest = await session.open(b.zip.buffer as ArrayBuffer);
  slow.release();
  assert.equal(await first, null);
  assert.equal(session.getSnapshot().loaded, latest);
  session.close();
});

test("closing cancels pending reads and a session can reopen after effect cleanup", async () => {
  const session = new VideoArchiveSession();
  const a = fixture("Pending"), b = fixture("Reopened");
  const slow = delayedBlob(a.zip);
  const pending = session.open(slow.blob);
  session.close();
  slow.release();
  assert.equal(await pending, null);
  assert.equal(session.getSnapshot().status, "idle");
  assert.ok(await session.open(b.zip));
  session.close();
});

test("invalid packages preserve the current package and expose typed errors", async () => {
  const session = new VideoArchiveSession();
  const a = fixture("Keep playing");
  const opened = await session.open(a.zip);
  assert.equal(await session.open(strToU8("invalid zip")), null);
  const state = session.getSnapshot();
  assert.equal(state.status, "error");
  assert.equal((state.error as Error & { code: string }).code, "archive_invalid");
  assert.equal(state.loaded, opened);
  assert.equal((await fetch(opened!.playback.resolveAsset(a.asset))).ok, true);
  session.close();
});

test("a late invalid read cannot overwrite a newer successful load", async () => {
  const session = new VideoArchiveSession();
  const slow = delayedBlob(strToU8("invalid zip"));
  const pending = session.open(slow.blob);
  const opened = await session.open(fixture("Valid").zip);
  slow.release();
  assert.equal(await pending, null);
  assert.equal(session.getSnapshot().status, "ready");
  assert.equal(session.getSnapshot().loaded, opened);
  assert.equal(session.getSnapshot().error, null);
  session.close();
});
