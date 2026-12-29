import type { AssetRef } from "@prompthon/promeo-contracts";
import { VideoArchiveError, type PortableVideoArchive } from "@prompthon/promeo-encoder";

export {
  readVideoArchive,
  VideoArchiveError,
  VIDEO_ARCHIVE_LIMIT,
  type PortableVideoArchive,
  type PromeoMetadata,
} from "@prompthon/promeo-encoder";

export interface PlayableVideoArchive extends PortableVideoArchive {
  resolveAsset: (asset: AssetRef) => string;
  dispose: () => void;
}
/** Blob URLs live only for the open package; dispose after replacing or closing it. */
export function createArchivePlayback(
  archive: PortableVideoArchive,
): PlayableVideoArchive {
  const urls = new Map<string, string>();
  let disposed = false;
  return {
    ...archive,
    resolveAsset(asset) {
      const key = `${asset.id}@${asset.version}`;
      const item = archive.assets.get(key);
      if (disposed || !item)
        throw new VideoArchiveError(
          "archive_asset_unavailable",
          `Asset unavailable: ${asset.name}`,
        );
      const cached = urls.get(key);
      if (cached) return cached;
      const { bytes } = item;
      const source = bytes.buffer instanceof ArrayBuffer
        ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
        : Uint8Array.from(bytes);
      const url = URL.createObjectURL(new Blob([source], { type: item.asset.mimeType }));
      urls.set(key, url);
      return url;
    },
    dispose() {
      disposed = true;
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    },
  };
}
