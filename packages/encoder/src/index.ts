import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import {
  duration, importSubtitles, isSubtitleTrack, parseDocument, projectData,
  referencedAssets, segments, SUBTITLE_LIMIT, validateLottie,
  type AssetRef, type VideoDocument, type SceneData, scenes, nodeData, VIDEO_KINDS,
} from "@prompthon/promeo-contracts";

export const PROMEO_EXTENSION = ".promeo";
export const PROMEO_SHORT_EXTENSION = ".prv";
export const PROMEO_EXTENSIONS = [PROMEO_SHORT_EXTENSION, PROMEO_EXTENSION] as const;

export function isPromeoFilename(name: string) {
  return PROMEO_EXTENSIONS.some(extension => name.toLowerCase().endsWith(extension));
}
export const PROMEO_MIME = "application/vnd.promeo+zip";
export const VIDEO_ARCHIVE_LIMIT = 600 * 1024 * 1024;
const EXPANDED_LIMIT = 650 * 1024 * 1024;
const ENTRY_LIMIT = 550 * 1024 * 1024;
const DOCUMENT_LIMIT = 12 * 1024 * 1024;
const METADATA_LIMIT = 64 * 1024;

export class VideoArchiveError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "VideoArchiveError";
  }
}

interface Encrypted {
  version: 1;
  algorithm: "AES-256-GCM";
  iv: string;
}

export interface PromeoMetadata {
  format: "promeo";
  version: 1;
  encoding: { version: 1; container: "zip"; profile: "portable" };
  encryption: { version: 0; algorithm: "none" } | Encrypted;
  document: { path: "document.json"; schemaVersion: 1 | 2 | 3; sha256: string };
  kandas?: { version: 1; sheets: number; prototypes: string[] };
  timeline: { fps: number; durationInFrames: number };
  assets: { count: number; bytes: number };
  subtitles: { segmentId: string; timebase: "frames" } | null;
}

export interface PortableVideoArchive {
  document: VideoDocument;
  assets: ReadonlyMap<string, { asset: AssetRef; bytes: Uint8Array }>;
  metadata?: PromeoMetadata;
}

type ArchiveSource = Blob | ArrayBuffer | Uint8Array;
type AssetSource = (asset: AssetRef) => Promise<Uint8Array> | Uint8Array;

function checkPath(path: string) {
  if (path.startsWith("/") || path.includes("\\") || path.includes("\0") ||
      path.split("/").includes("..") || /^[a-z]:/i.test(path))
    throw new VideoArchiveError("archive_path_invalid", "Invalid package path.");
}

function checkSize(size: number) {
  if (size > VIDEO_ARCHIVE_LIMIT)
    throw new VideoArchiveError("archive_too_large", "The package exceeds 600 MiB.");
}

function checkEntry(name: string, size: number, expanded: number) {
  if (expanded > EXPANDED_LIMIT || (name !== "payload.bin" && size > ENTRY_LIMIT))
    throw new VideoArchiveError("archive_expanded_too_large", "The expanded package exceeds its size limit.");
  if (name === "document.json" && size > DOCUMENT_LIMIT)
    throw new VideoArchiveError("archive_document_too_large", "The project JSON exceeds 12 MiB.");
  if (name === "metadata.json" && size > METADATA_LIMIT)
    throw new VideoArchiveError("archive_metadata_invalid", "The package metadata exceeds 64 KiB.");
}

function bufferView(bytes: Uint8Array) {
  return bytes.buffer instanceof ArrayBuffer
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : Uint8Array.from(bytes);
}

async function sha256(bytes: Uint8Array) {
  const hash = await crypto.subtle.digest("SHA-256", bufferView(bytes));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}

function summary(document: VideoDocument, refs: AssetRef[]) {
  const { graph } = document;
  const sheets = scenes(graph).flatMap(s => s.data.sheet ? [s.data.sheet] : []);
  const prototypes = [...new Set(sheets.flatMap(sheet =>
    sheet.blocks.map(b => `${b.prototypeId}@${b.schemaVersion}`)))].sort();
  const track = segments(graph).find(s => !s.scene && isSubtitleTrack(s.data));
  return {
    ...(sheets.length ? {kandas: {version: 1 as const, sheets: sheets.length, prototypes}} : {}),
    timeline: { fps: projectData(graph).fps, durationInFrames: duration(graph) },
    assets: { count: refs.length, bytes: refs.reduce((sum, a) => sum + a.size, 0) },
    subtitles: track ? { segmentId: track.issue.id, timebase: "frames" as const } : null,
  };
}

function readHeader(bytes: Uint8Array) {
  let meta: PromeoMetadata;
  try {
    meta = JSON.parse(strFromU8(bytes));
  } catch {
    throw new VideoArchiveError("archive_metadata_invalid", "Invalid metadata.json.");
  }
  if (meta?.format !== "promeo" || meta.version !== 1 ||
      meta.encoding?.version !== 1 || meta.encoding.container !== "zip" ||
      meta.encoding.profile !== "portable")
    throw new VideoArchiveError("archive_version_unsupported", "Unsupported Promeo package or encoding version.");
  const encryption = meta.encryption;
  if (encryption?.version === 0 && encryption.algorithm === "none") return meta;
  if (encryption?.version === 1 && encryption.algorithm === "AES-256-GCM" &&
      typeof encryption.iv === "string" && /^[a-f0-9]{24}$/.test(encryption.iv)) return meta;
  throw new VideoArchiveError("archive_encryption_unsupported", "Unsupported Promeo encryption version.");
}

export async function importArchiveKey(bytes: Uint8Array) {
  if (bytes.length !== 32)
    throw new VideoArchiveError("archive_key_invalid", "Select a 32-byte Promeo key file.");
  return crypto.subtle.importKey("raw", bufferView(bytes), "AES-GCM", false, ["encrypt", "decrypt"]);
}

function requireKey(key?: CryptoKey) {
  if (!key)
    throw new VideoArchiveError("archive_key_required", "Choose the 32-byte key for this project.");
  if (key.algorithm.name !== "AES-GCM" || (key.algorithm as AesKeyAlgorithm).length !== 256)
    throw new VideoArchiveError("archive_key_invalid", "A 256-bit AES-GCM key is required.");
  return key;
}

/** The outer header is authenticated verbatim. Only the version and IV are public. */
async function seal(zip: Uint8Array, metadata: PromeoMetadata, key: CryptoKey) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const { format, version, encoding } = metadata;
  const encryption: Encrypted = {
    version: 1, algorithm: "AES-256-GCM",
    iv: Array.from(iv, byte => byte.toString(16).padStart(2, "0")).join(""),
  };
  const header = strToU8(JSON.stringify({ format, version, encoding, encryption }));
  const ciphertext = await crypto.subtle.encrypt({
    name: "AES-GCM", iv, additionalData: bufferView(header), tagLength: 128,
  }, requireKey(key), bufferView(zip));
  return zipSync({ "metadata.json": header, "payload.bin": new Uint8Array(ciphertext) }, { level: 0 });
}

async function unseal(header: Uint8Array, encryption: Encrypted, payload: Uint8Array, secret: CryptoKey) {
  const iv = Uint8Array.from(encryption.iv.match(/../g)!, pair => parseInt(pair, 16));
  try {
    return await crypto.subtle.decrypt({
      name: "AES-GCM", iv, additionalData: bufferView(header), tagLength: 128,
    }, secret, bufferView(payload));
  } catch {
    throw new VideoArchiveError("archive_auth_failed", "Project authentication failed. Check the key and file.");
  }
}

async function validateMetadata(meta: PromeoMetadata, json: Uint8Array, document: VideoDocument, refs: AssetRef[]) {
  const expected = summary(document, refs);
  if (meta.document?.path !== "document.json" || meta.document.schemaVersion !== document.schemaVersion ||
      meta.document.sha256 !== await sha256(json) ||
      (expected.kandas ? (meta.kandas?.version !== 1 || meta.kandas.sheets !== expected.kandas.sheets ||
        JSON.stringify(meta.kandas.prototypes) !== JSON.stringify(expected.kandas.prototypes)) : meta.kandas !== undefined) ||
      meta.timeline?.fps !== expected.timeline.fps || meta.timeline.durationInFrames !== expected.timeline.durationInFrames ||
      meta.assets?.count !== expected.assets.count || meta.assets.bytes !== expected.assets.bytes ||
      (expected.subtitles ? meta.subtitles?.segmentId !== expected.subtitles.segmentId ||
        meta.subtitles.timebase !== "frames" : meta.subtitles !== null))
    throw new VideoArchiveError("archive_metadata_mismatch", "The package metadata does not match document.json.");
}

const assetPath = (a: AssetRef) => `assets/${a.id}/${a.version}`;

function lottieKeys(document: VideoDocument) {
  return new Set(segments(document.graph)
    .filter(s => s.data.type === "lottie" && s.data.asset)
    .map(s => assetPath(s.data.asset!)));
}

async function verifyAsset(asset: AssetRef, content: Uint8Array, lottie: boolean) {
  if (!content)
    throw new VideoArchiveError("archive_asset_missing", `Missing asset: ${asset.name}`);
  if (content.length !== asset.size || await sha256(content) !== asset.sha256)
    throw new VideoArchiveError("archive_asset_mismatch", `Asset checksum mismatch: ${asset.name}`);
  if (lottie) {
    try {
      validateLottie(JSON.parse(strFromU8(content)));
    } catch {
      throw new VideoArchiveError("archive_lottie_invalid", `Unsupported Lottie asset: ${asset.name}`);
    }
  }
}

/** The graph owns the Sheet in memory. On disk its reference and digest are
 * part of the checksummed document, with exactly one file per owning Scene. */
async function encodeDocument(document: VideoDocument) {
  const copy = structuredClone(parseDocument(document));
  const sheets: Record<string, Uint8Array> = {};
  let sheetBytes = 0;
  for (const { data } of scenes(copy.graph)) {
    if (!data.sheet) continue;
    const { sheetId } = data.sheet;
    const bytes = strToU8(JSON.stringify(data.sheet));
    sheetBytes += bytes.length;
    sheets[`sheets/${sheetId}.json`] = bytes;
    delete data.sheet;
    Object.assign(data, { sheetRef: { sheetId, sha256: await sha256(bytes) } });
  }
  const json = strToU8(JSON.stringify(copy));
  checkEntry("document.json", json.length + sheetBytes, json.length + sheetBytes);
  return { json, sheets, sheetBytes };
}

async function decodeDocument(json: Uint8Array, entries: Record<string, Uint8Array>) {
  const raw = JSON.parse(strFromU8(json)) as VideoDocument;
  if (raw.schemaVersion >= 2) {
    const unused = new Set(Object.keys(entries).filter(name => name.startsWith("sheets/")));
    for (const issue of raw.graph.issues) {
      if (issue.kind !== VIDEO_KINDS.scene) continue;
      const data = nodeData<SceneData & {sheetRef?: {sheetId: string; sha256: string}}>(issue);
      if ("sheet" in data) throw new Error("A packaged Sheet must be referenced.");
      if (!("sheetRef" in data)) continue;
      const { sheetId, sha256: digest } = data.sheetRef!;
      const path = `sheets/${sheetId}.json`;
      if (!unused.delete(path) || await sha256(entries[path]) !== digest)
        throw new Error("Invalid Sheet reference.");
      const sheet = JSON.parse(strFromU8(entries[path]));
      if (sheet.sheetId !== sheetId) throw new Error("Sheet ID mismatch.");
      data.sheet = sheet;
      delete data.sheetRef;
    }
    if (unused.size) throw new Error("Unreferenced Sheet.");
  }
  return parseDocument(raw);
}

/** Lossless portable profile. Keep compressed media byte-addressable in the ZIP. */
export async function encodeVideoArchive(document: VideoDocument, load: AssetSource, key?: CryptoKey) {
  const { json, sheets, sheetBytes } = await encodeDocument(document);
  const refs = referencedAssets(document.graph);
  const metadata: PromeoMetadata = {
    format: "promeo", version: 1,
    encoding: { version: 1, container: "zip", profile: "portable" },
    encryption: { version: 0, algorithm: "none" },
    document: { path: "document.json", schemaVersion: document.schemaVersion, sha256: await sha256(json) },
    ...summary(document, refs),
  };
  const header = strToU8(JSON.stringify(metadata));
  checkEntry("metadata.json", header.length, header.length);
  const files: Zippable = {
    "metadata.json": [header, { level: 0 }],
    "document.json": [json, { level: 6 }],
    ...sheets,
  };
  const lotties = lottieKeys(document);
  let expanded = header.length + json.length + sheetBytes;
  for (const asset of refs) {
    const path = assetPath(asset);
    checkPath(path);
    if (files[path]) throw new VideoArchiveError("archive_path_invalid", "Duplicate asset path.");
    expanded += asset.size;
    checkEntry(path, asset.size, expanded);
    const bytes = await load(asset);
    await verifyAsset(asset, bytes, lotties.has(path));
    const compress = /^(text\/|application\/json|image\/svg\+xml|audio\/(x-)?wav)/i.test(asset.mimeType);
    files[path] = [bytes, { level: compress ? 6 : 0 }];
  }
  // A retry of the same approved release must produce the same object bytes.
  const zip = zipSync(files, document.captureRelease ? {mtime:new Date(2000,0,1)} : {});
  checkSize(zip.length);
  const output = key ? await seal(zip, metadata, key) : zip;
  checkSize(output.length);
  return new Blob([bufferView(output)], { type: PROMEO_MIME });
}

export async function repackVideoArchive(archive: PortableVideoArchive, document = archive.document, key?: CryptoKey) {
  if (archive.metadata?.encryption.version === 1) requireKey(key);
  const { captureRelease, ...draft } = document;
  return encodeVideoArchive(draft, asset => {
    const item = archive.assets.get(`${asset.id}@${asset.version}`);
    if (!item) throw new VideoArchiveError("archive_asset_missing", `Missing asset: ${asset.name}`);
    return item.bytes;
  }, key);
}

function readDirectory(bytes: Uint8Array) {
  let expanded = 0, documentBytes = 0;
  const names = new Set<string>();
  const invalid = () => new VideoArchiveError("archive_invalid", "This file is not a valid video package.");
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter(entry) {
        const { name, originalSize } = entry;
        checkPath(name);
        if (names.has(name)) throw new VideoArchiveError("archive_path_invalid", "Duplicate package path.");
        names.add(name);
        expanded += originalSize;
        checkEntry(name, originalSize, expanded);
        if (entry.compression === 0 && entry.size !== originalSize) throw invalid();
        if (name === "payload.bin" && entry.compression !== 0) throw invalid();
        if (name === "document.json" || name.startsWith("sheets/")) {
          documentBytes += originalSize;
          checkEntry("document.json", documentBytes, expanded);
          return true;
        }
        return name === "metadata.json" ||
          (name === "captions.srt" && originalSize <= SUBTITLE_LIMIT);
      },
    });
  } catch (error) {
    if (error instanceof VideoArchiveError) throw error;
    throw invalid();
  }
  const metadata = entries["metadata.json"] ? readHeader(entries["metadata.json"]) : undefined;
  return { names, entries, metadata };
}

/** Validate the directory and document before allocating referenced media. */
const packageHashes = new WeakMap<VideoDocument,string>();
export const capturePackageHash = (document:VideoDocument) => packageHashes.get(document);
export async function readVideoArchive(input: ArchiveSource, key?: CryptoKey): Promise<PortableVideoArchive> {
  checkSize(input instanceof Blob ? input.size : input.byteLength);
  const bytes = input instanceof Blob ? new Uint8Array(await input.arrayBuffer())
    : input instanceof Uint8Array ? input : new Uint8Array(input);
  const directory = readDirectory(bytes);
  const { metadata, names, entries } = directory;
  if (metadata?.encryption.version === 1) {
    if (names.size !== 2 || !names.has("payload.bin"))
      throw new VideoArchiveError("archive_invalid", "Invalid encrypted project.");
    const secret = requireKey(key);
    const payload = unzipSync(bytes, { filter: e => e.name === "payload.bin" })["payload.bin"]!;
    const inner = new Uint8Array(await unseal(entries["metadata.json"]!, metadata.encryption, payload, secret));
    const decoded = readDirectory(inner);
    if (!decoded.metadata || decoded.metadata.encryption.version !== 0)
      throw new VideoArchiveError("archive_invalid", "An encrypted project must contain one portable project.");
    const archive = await readPortable(inner, decoded);
    if (archive.document.captureRelease) packageHashes.set(archive.document,await sha256(bytes));
    return { ...archive, metadata: { ...decoded.metadata, encryption: metadata.encryption } };
  }
  if (!metadata && input instanceof Blob && "name" in input && isPromeoFilename(String(input.name)))
    throw new VideoArchiveError("archive_metadata_missing", "A .prv or .promeo file requires metadata.json.");
  const archive = await readPortable(bytes, directory);
  if (archive.document.captureRelease) packageHashes.set(archive.document,await sha256(bytes));
  return archive;
}

async function readPortable(bytes: Uint8Array, { entries, metadata }: ReturnType<typeof readDirectory>) {
  const json = entries["document.json"];
  if (!json)
    throw new VideoArchiveError("archive_document_missing", "The package is missing document.json.");
  let document: VideoDocument;
  try {
    document = await decodeDocument(json, entries);
  } catch {
    throw new VideoArchiveError("archive_document_invalid", "The project JSON is invalid or incompatible.");
  }
  if (!metadata && document.schemaVersion >= 2)
    throw new VideoArchiveError("archive_metadata_missing", "A Sheet project requires metadata.json.");
  const refs = referencedAssets(document.graph);
  if (metadata) await validateMetadata(metadata, json, document, refs);
  if (!metadata && entries["captions.srt"] && !segments(document.graph).some(s => s.data.type === "caption")) {
    try {
      document = importSubtitles(document, strFromU8(entries["captions.srt"]));
    } catch {
      // A malformed optional sidecar must not prevent opening a legacy project.
    }
  }
  const paths = new Set(refs.map(assetPath));
  let media: Record<string, Uint8Array>;
  try {
    media = unzipSync(bytes, { filter: entry => paths.has(entry.name) });
  } catch {
    throw new VideoArchiveError("archive_invalid", "Invalid media in this package.");
  }
  const assets = new Map<string, { asset: AssetRef; bytes: Uint8Array }>();
  const lotties = lottieKeys(document);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(4, refs.length) }, async () => {
    while (cursor < refs.length) {
      const asset = refs[cursor++]!;
      const path = assetPath(asset);
      const content = media[path]!;
      await verifyAsset(asset, content, lotties.has(path));
      assets.set(`${asset.id}@${asset.version}`, { asset, bytes: content });
    }
  }));
  return { document, assets, metadata };
}
