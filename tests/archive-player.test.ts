import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { zipSync, unzipSync, strFromU8, strToU8 } from "fflate";
import {
  createDocument,
  addNode,
  defaultSegment,
  defaultLayer,
  defaultScene,
  duration,
  importSubtitles,
  isSubtitleTrack,
  segments,
  subtitleTracks,
  updateNode,
  children,
  scenes,
  VIDEO_KINDS,
  type AssetRef,
} from "../packages/contracts/src/index.js";
import {
  readVideoArchive,
  createArchivePlayback,
} from "../packages/renderer/src/archive.js";
import {
  encodeVideoArchive, importArchiveKey, PROMEO_MIME, repackVideoArchive,
} from "../packages/encoder/src/index.js";

const image = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==",
    "base64",
  ),
);
function fixture(
  content: Uint8Array = image,
  type: "image" | "lottie" = "image",
) {
  let document = createDocument("Portable video");
  const scene = scenes(document.graph)[0]!,
    layer = children(document.graph, scene.issue.id, VIDEO_KINDS.layer)[0]!;
  const asset: AssetRef = {
    id: randomUUID(),
    version: randomUUID(),
    name: type === "image" ? "dot.png" : "motion.json",
    mimeType: type === "image" ? "image/png" : "application/json",
    size: content.length,
    sha256: createHash("sha256").update(content).digest("hex"),
  };
  document = addNode(
    document,
    VIDEO_KINDS.segment,
    { ...defaultSegment(type), asset },
    layer.id,
  ).document;
  const files = {
    "document.json": strToU8(JSON.stringify(document)),
    [`assets/${asset.id}/${asset.version}`]: content,
  };
  return { document, asset, files };
}
test("existing v1 Studio packages resolve immutable media without a service", async () => {
  const f = fixture(),
    archive = await readVideoArchive(zipSync(f.files));
  assert.equal(archive.document.projectId, f.document.projectId);
  assert.deepEqual(
    archive.assets.get(`${f.asset.id}@${f.asset.version}`)!.bytes,
    image,
  );
  const playback = createArchivePlayback(archive),
    url = playback.resolveAsset(f.asset);
  assert.match(url, /^blob:/);
  assert.deepEqual(
    new Uint8Array(await (await fetch(url)).arrayBuffer()),
    image,
  );
  playback.dispose();
  assert.throws(() => playback.resolveAsset(f.asset), /Asset unavailable/);
  playback.dispose();
});
test("missing or tampered media is rejected before playback", async () => {
  const f = fixture(),
    key = `assets/${f.asset.id}/${f.asset.version}`;
  await assert.rejects(
    readVideoArchive(zipSync({ "document.json": f.files["document.json"] })),
    { code: "archive_asset_missing" },
  );
  await assert.rejects(
    readVideoArchive(zipSync({ ...f.files, [key]: strToU8("replaced") })),
    { code: "archive_asset_mismatch" },
  );
});
test("invalid documents, traversal paths and forged expansion sizes are rejected", async () => {
  const f = fixture();
  await assert.rejects(
    readVideoArchive(zipSync({ "document.json": strToU8("{}") })),
    { code: "archive_document_invalid" },
  );
  await assert.rejects(
    readVideoArchive(zipSync({ ...f.files, "../outside.txt": strToU8("x") })),
    { code: "archive_path_invalid" },
  );
  const zip = zipSync(f.files),
    view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (let i = 0; i < zip.length - 28; i++)
    if (view.getUint32(i, true) === 0x02014b50) {
      view.setUint32(i + 24, 600 * 1024 * 1024, true);
      break;
    }
  await assert.rejects(readVideoArchive(zip), {
    code: "archive_expanded_too_large",
  });
});
test("Lottie references are validated by segment type, including generic .json names", async () => {
  const lottie = strToU8(
    JSON.stringify({
      fr: 30,
      w: 64,
      h: 64,
      op: 60,
      layers: [],
      assets: [{ p: "https://example.com/external.png" }],
    }),
  );
  await assert.rejects(
    readVideoArchive(zipSync(fixture(lottie, "lottie").files)),
    { code: "archive_lottie_invalid" },
  );
});
test("source text in a ZIP is data and is never executed", async () => {
  const f = fixture(),
    files = {
      ...f.files,
      "source/run.js": strToU8("throw new Error('must not run')"),
    };
  const result = await readVideoArchive(zipSync(files));
  assert.equal(result.assets.size, 1);
});

test("portable packages index the document, compress JSON and keep encoded media intact", async () => {
  const f = fixture();
  const blob = await encodeVideoArchive(f.document, () => image);
  assert.equal(blob.type, PROMEO_MIME);
  const compression = new Map<string, number>();
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()), {
    filter: entry => {
      compression.set(entry.name, entry.compression);
      return true;
    },
  });
  assert.deepEqual([...compression.values()], [0, 8, 0]);
  const result = await readVideoArchive(new File([blob], "movie.promeo"));
  assert.deepEqual(result.document, f.document);
  assert.deepEqual(await readVideoArchive(new File([blob], "movie.prv")), result);
  assert.equal(result.metadata?.version, 1);
  assert.equal(result.metadata?.encryption.version, 0);
  assert.deepEqual(result.metadata?.assets, { count: 1, bytes: image.length });
  assert.deepEqual(result.assets.get(`${f.asset.id}@${f.asset.version}`)!.bytes, image);
  const meta = JSON.parse(strFromU8(files["metadata.json"]!));
  for (const [patch, code] of [
    [{ version: 2 }, "archive_version_unsupported"],
    [{ encoding: { ...meta.encoding, version: 2 } }, "archive_version_unsupported"],
    [{ encryption: { version: 9 } }, "archive_encryption_unsupported"],
    [{ timeline: { ...meta.timeline, fps: 99 } }, "archive_metadata_mismatch"],
  ] as const) {
    const bad = zipSync({ ...files, "metadata.json": strToU8(JSON.stringify({ ...meta, ...patch })) });
    await assert.rejects(readVideoArchive(bad), { code });
  }
  const altered = strToU8(JSON.stringify(f.document, null, 2));
  await assert.rejects(readVideoArchive(zipSync({ ...files, "document.json": altered })),
    { code: "archive_metadata_mismatch" });
  const legacy = new File([new Uint8Array(zipSync(f.files))], "renamed.promeo");
  await assert.rejects(readVideoArchive(legacy), { code: "archive_metadata_missing" });
  await assert.rejects(readVideoArchive(new File([legacy], "renamed.prv")), { code: "archive_metadata_missing" });
  await assert.rejects(encodeVideoArchive(f.document, () => strToU8("wrong")), { code: "archive_asset_mismatch" });
});

test("protected projects authenticate both header and payload and require a key on save", async () => {
  const { document } = fixture();
  const key = await importArchiveKey(crypto.getRandomValues(new Uint8Array(32)));
  const wrong = await importArchiveKey(crypto.getRandomValues(new Uint8Array(32)));
  const blob = await encodeVideoArchive(document, () => image, key);
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  assert.deepEqual(Object.keys(files), ["metadata.json", "payload.bin"]);
  await assert.rejects(readVideoArchive(blob), { code: "archive_key_required" });
  await assert.rejects(readVideoArchive(blob, wrong), { code: "archive_auth_failed" });
  const archive = await readVideoArchive(blob, key);
  assert.deepEqual(archive.document, document);
  assert.equal(archive.metadata?.encryption.version, 1);
  await assert.rejects(repackVideoArchive(archive), { code: "archive_key_required" });
  const saved = await readVideoArchive(await repackVideoArchive(archive, document, key), key);
  assert.notDeepEqual(saved.metadata?.encryption, archive.metadata?.encryption);
  const header = strToU8(strFromU8(files["metadata.json"]!) + " ");
  const changed = zipSync({ ...files, "metadata.json": header }, { level: 0 });
  await assert.rejects(readVideoArchive(changed, key), { code: "archive_auth_failed" });
  files["payload.bin"]![0] ^= 1;
  await assert.rejects(readVideoArchive(zipSync(files, { level: 0 }), key), { code: "archive_auth_failed" });
});

test("SRT reimport replaces one global track without moving scenes or changing native captions", async () => {
  const f = fixture();
  const scene = defaultScene("Second", 1);
  const original = addNode(f.document, VIDEO_KINDS.scene, scene, f.document.graph.rootIssueId).document;
  const srt = "\uFEFF1\r\n00:00:07,000 --> 00:00:09,000\r\nOne\r\nline\r\n\r\n2\r\n00:00:15,000 --> 00:00:19,000\r\nEnd";
  const first = importSubtitles(original, srt);
  const track = segments(first.graph).find(s => isSubtitleTrack(s.data))!;
  assert.equal(track.scene, null);
  assert.equal(track.startFrame, 0);
  const cues = Object.values(track.data.cues);
  assert.deepEqual(cues.map(c => [c.startFrame, c.endFrame, c.text]), [[210, 270, "One\nline"], [450, 480, "End"]]);
  const second = importSubtitles(first, "1\n00:00:00.000 --> 00:00:01.500\nNew", "new.srt");
  assert.deepEqual(scenes(second.graph), scenes(original.graph));
  assert.equal(duration(second.graph), duration(original.graph));
  assert.equal(segments(original.graph).length, 1);
  assert.equal(segments(second.graph).filter(s => isSubtitleTrack(s.data)).length, 1);
  assert.throws(() => importSubtitles(second, "1\n00:01:00,000 --> 00:01:01,000\nLate"));
  const restored = await readVideoArchive(await encodeVideoArchive(second, () => image));
  assert.equal(restored.metadata?.subtitles?.segmentId, track.issue.id);
  assert.deepEqual(restored.document, second);
  const sidecar = { ...f.files, "captions.srt": strToU8(srt) };
  const legacy = await readVideoArchive(zipSync(sidecar));
  assert.ok(segments(legacy.document.graph).some(s => isSubtitleTrack(s.data)));
  const layer = segments(f.document.graph)[0]!.layer;
  const authored = addNode(f.document, VIDEO_KINDS.segment, defaultSegment("caption"), layer.id).document;
  const embedded = await readVideoArchive(zipSync({ ...sidecar, "document.json": strToU8(JSON.stringify(authored)) }));
  assert.deepEqual(embedded.document, authored);
  const replacement = importSubtitles(authored, srt);
  assert.equal(segments(replacement.graph).filter(s => s.data.type === "caption").length, 2);
});

test("legacy text cues require a matching subtitle bar and keep ordinary headings visible", () => {
  let doc = createDocument();
  const scene = scenes(doc.graph)[0]!.issue.id;
  const layer = children(doc.graph, scene, VIDEO_KINDS.layer)[0]!.id;
  doc = updateNode(doc, layer, { name: "English subtitles" });
  for (const name of ["English cue 1", "Title"]) {
    doc = addNode(doc, VIDEO_KINDS.segment, { ...defaultSegment("text"), name }, layer).document;
  }
  assert.equal(subtitleTracks(segments(doc.graph)).original.length, 0);
  const bar = addNode(doc, VIDEO_KINDS.layer, defaultLayer("Caption background"), scene);
  doc = addNode(bar.document, VIDEO_KINDS.segment,
    { ...defaultSegment("shape"), name: "Subtitle bar 1" }, bar.issue.id).document;
  const next = importSubtitles(doc, "1\n00:00:00,000 --> 00:00:02,000\nHello");
  const { original, imported } = subtitleTracks(segments(next.graph));
  assert.deepEqual(original.map(s => s.data.name), ["English cue 1", "Subtitle bar 1"]);
  assert.equal(imported.length, 1);
});
