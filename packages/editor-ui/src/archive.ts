import { encodeVideoArchive, readVideoArchive, VIDEO_ARCHIVE_LIMIT } from "@prompthon/promeo-encoder";
import {
  parseDocument,
  referencedAssets,
  type VideoDocument,
  type AssetRef,
} from "@prompthon/promeo-contracts";
import { stored, persist } from "./storage.js";
import type { StudioTransport } from "./transport.js";
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function projectArchive(
  document: VideoDocument,
  transport?: StudioTransport,
  archiveKey?: CryptoKey,
) {
  const {captureRelease, ...draft} = document;
  return encodeVideoArchive(draft, async asset => {
    const blob = transport
      ? await fetch((await transport.assetAccess(asset)).url).then((r) => {
          if (!r.ok) throw new Error(`素材不可用：${asset.name}`);
          return r.blob();
        })
      : await stored<Blob>(`asset:${asset.id}@${asset.version}`);
    if (!blob) throw new Error(`素材缺失：${asset.name}`);
    return new Uint8Array(await blob.arrayBuffer());
  }, archiveKey);
}
export async function importArchive(file: File, assetScope?: string, archiveKey?: CryptoKey) {
  if (file.size > VIDEO_ARCHIVE_LIMIT) throw new Error("工程包超过 600 MiB");
  if (/\.json$/i.test(file.name)) {
    const document = parseDocument(JSON.parse(await file.text()));
    delete document.captureRelease;
    return document;
  }
  const { document, assets } = await readVideoArchive(file, archiveKey);
  for (const { asset: a, bytes } of assets.values()) {
    await persist(
      `${assetScope ? `staged:${assetScope}:` : ""}asset:${a.id}@${a.version}`,
      new Blob([new Uint8Array(bytes)], { type: a.mimeType }),
    );
  }
  delete document.captureRelease;
  return document;
}
export async function remapTeamAssets(
  doc: VideoDocument,
  transport: StudioTransport,
  assetScope?: string,
) {
  const next = structuredClone(doc),
    refs = new Map<string, AssetRef>();
  const assets = referencedAssets(doc.graph);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, assets.length) }, async () => {
      while (cursor < assets.length) {
        const a = assets[cursor++]!;
        const blob = await stored<Blob>(
          `${assetScope ? `staged:${assetScope}:` : ""}asset:${a.id}@${a.version}`,
        );
        if (!blob) throw new Error(`本地素材缺失：${a.name}`);
        refs.set(
          `${a.id}@${a.version}`,
          await transport.upload(
            new File([blob], a.name, { type: a.mimeType }),
          ),
        );
      }
    }),
  );
  const walk = (v: any): any => {
    if (!v || typeof v !== "object") return v;
    if (
      typeof v.id === "string" &&
      typeof v.version === "string" &&
      typeof v.sha256 === "string"
    )
      return refs.get(`${v.id}@${v.version}`) ?? v;
    return Array.isArray(v)
      ? v.map(walk)
      : Object.fromEntries(
          Object.entries(v).map(([k, value]) => [k, walk(value)]),
        );
  };
  return walk(next) as VideoDocument;
}
