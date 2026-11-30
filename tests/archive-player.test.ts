import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { zipSync, strToU8 } from "fflate";
import {
  createDocument,
  addNode,
  defaultSegment,
  children,
  scenes,
  VIDEO_KINDS,
  type AssetRef,
} from "../packages/contracts/src/index.js";
import {
  readVideoArchive,
  createArchivePlayback,
} from "../packages/renderer/src/archive.js";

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
