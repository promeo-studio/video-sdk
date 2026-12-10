import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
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
) {
  const files: Record<string, Uint8Array> = {
    "document.json": strToU8(JSON.stringify(document, null, 2)),
    "README.txt": strToU8(
      "Prompthon Video Studio project package. Assets are immutable and SHA-256 pinned. Source is data until an installed renderer is explicitly registered.\n",
    ),
  };
  for (const asset of referencedAssets(document.graph)) {
    const blob = transport
      ? await fetch((await transport.assetAccess(asset)).url).then((r) => {
          if (!r.ok) throw new Error(`素材不可用：${asset.name}`);
          return r.blob();
        })
      : await stored<Blob>(`asset:${asset.id}@${asset.version}`);
    if (!blob) throw new Error(`素材缺失：${asset.name}`);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const hash = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
    if (hash !== asset.sha256 || bytes.length !== asset.size)
      throw new Error(`素材校验失败：${asset.name}`);
    files[`assets/${asset.id}/${asset.version}`] = bytes;
  }
  return new Blob([new Uint8Array(zipSync(files, { level: 0 }))], {
    type: "application/zip",
  });
}
export async function importArchive(file: File, assetScope?: string) {
  if (file.size > 600 * 1024 * 1024) throw new Error("工程包超过 600 MiB");
  if (file.name.endsWith(".json"))
    return parseDocument(JSON.parse(await file.text()));
  let expanded = 0;
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) => {
      expanded += entry.originalSize;
      if (
        expanded > 650 * 1024 * 1024 ||
        entry.originalSize > 550 * 1024 * 1024
      )
        throw new Error("工程包解压后超过限制");
      return !entry.name.includes("..") && !entry.name.startsWith("/");
    },
  });
  if (!entries["document.json"]) throw new Error("工程包缺少 document.json");
  const d = parseDocument(JSON.parse(strFromU8(entries["document.json"])));
  for (const a of referencedAssets(d.graph)) {
    const bytes = entries[`assets/${a.id}/${a.version}`];
    if (!bytes) throw new Error(`工程包缺少 ${a.name}`);
    const hash = Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)),
      ),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
    if (hash !== a.sha256 || bytes.length !== a.size)
      throw new Error(`素材校验失败：${a.name}`);
    await persist(
      `${assetScope ? `staged:${assetScope}:` : ""}asset:${a.id}@${a.version}`,
      new Blob([new Uint8Array(bytes)], { type: a.mimeType }),
    );
  }
  return d;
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
