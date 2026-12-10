import { id, type AssetRef } from "@prompthon/promeo-contracts";
import { mediaInfo, type StudioTransport } from "./transport.js";
import { stored, persist } from "./storage.js";
export async function importAsset(file: File, transport?: StudioTransport) {
  if (transport) return transport.upload(file);
  const hash = Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
      ),
      (b) => b.toString(16).padStart(2, "0"),
    ).join(""),
    asset: AssetRef = {
      id: id(),
      version: id(),
      sha256: hash,
      mimeType:
        file.type ||
        (/\.json$/i.test(file.name)
          ? "application/json"
          : "application/octet-stream"),
      name: file.name,
      size: file.size,
      ...(await mediaInfo(file)),
    };
  await persist(`asset:${asset.id}@${asset.version}`, file);
  return asset;
}
export async function localAsset(asset: AssetRef) {
  const blob = await stored<Blob>(`asset:${asset.id}@${asset.version}`);
  if (!blob) throw new Error(`素材缺失：${asset.name}`);
  return URL.createObjectURL(blob);
}
