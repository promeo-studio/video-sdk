import { unzipSync, strFromU8 } from "fflate";
import {
  parseDocument,
  referencedAssets,
  segments,
  validateLottie,
  type AssetRef,
  type VideoDocument,
} from "@prompthon/promeo-contracts";

export const VIDEO_ARCHIVE_LIMIT = 600 * 1024 * 1024;
const EXPANDED_LIMIT = 650 * 1024 * 1024;
export class VideoArchiveError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "VideoArchiveError";
  }
}
export interface PortableVideoArchive {
  document: VideoDocument;
  assets: ReadonlyMap<string, { asset: AssetRef; bytes: Uint8Array }>;
}
/** Read data only. Source files in an archive are never evaluated or installed. */
export async function readVideoArchive(
  input: Blob | ArrayBuffer | Uint8Array,
): Promise<PortableVideoArchive> {
  const size = input instanceof Blob ? input.size : input.byteLength;
  if (size > VIDEO_ARCHIVE_LIMIT)
    throw new VideoArchiveError(
      "archive_too_large",
      "The package exceeds 600 MiB.",
    );
  const bytes =
    input instanceof Blob
      ? new Uint8Array(await input.arrayBuffer())
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input);
  let expanded = 0;
  const names = new Set<string>();
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter(entry) {
        expanded += entry.originalSize;
        if (expanded > EXPANDED_LIMIT || entry.originalSize > 550 * 1024 * 1024)
          throw new VideoArchiveError(
            "archive_expanded_too_large",
            "The expanded package exceeds its size limit.",
          );
        if (
          entry.name.startsWith("/") ||
          entry.name.includes("\\") ||
          entry.name.split("/").includes("..") ||
          /^[a-z]:/i.test(entry.name) ||
          names.has(entry.name)
        )
          throw new VideoArchiveError(
            "archive_path_invalid",
            "The package contains an invalid or duplicate path.",
          );
        names.add(entry.name);
        return (
          entry.name === "document.json" || entry.name.startsWith("assets/")
        );
      },
    });
  } catch (error) {
    if (error instanceof VideoArchiveError) throw error;
    throw new VideoArchiveError(
      "archive_invalid",
      "This file is not a valid video package.",
    );
  }
  if (!entries["document.json"])
    throw new VideoArchiveError(
      "archive_document_missing",
      "The package is missing document.json.",
    );
  if (entries["document.json"].byteLength > 12 * 1024 * 1024)
    throw new VideoArchiveError(
      "archive_document_too_large",
      "The project JSON exceeds 12 MiB.",
    );
  let document: VideoDocument;
  try {
    document = parseDocument(JSON.parse(strFromU8(entries["document.json"])));
  } catch {
    throw new VideoArchiveError(
      "archive_document_invalid",
      "The project JSON is invalid or incompatible.",
    );
  }
  const assets = new Map<string, { asset: AssetRef; bytes: Uint8Array }>();
  const refs = referencedAssets(document.graph);
  const lotties = new Set(
    segments(document.graph)
      .filter((s) => s.data.type === "lottie" && s.data.asset)
      .map((s) => `${s.data.asset!.id}@${s.data.asset!.version}`),
  );
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, refs.length) }, async () => {
      while (cursor < refs.length) {
        const asset = refs[cursor++]!,
          content = entries[`assets/${asset.id}/${asset.version}`];
        if (!content)
          throw new VideoArchiveError(
            "archive_asset_missing",
            `Missing asset: ${asset.name}`,
          );
        const hash = Array.from(
          new Uint8Array(
            await crypto.subtle.digest(
              "SHA-256",
              Uint8Array.from(content).buffer,
            ),
          ),
          (b) => b.toString(16).padStart(2, "0"),
        ).join("");
        if (content.length !== asset.size || hash !== asset.sha256)
          throw new VideoArchiveError(
            "archive_asset_mismatch",
            `Asset checksum mismatch: ${asset.name}`,
          );
        if (lotties.has(`${asset.id}@${asset.version}`)) {
          try {
            validateLottie(JSON.parse(strFromU8(content)));
          } catch {
            throw new VideoArchiveError(
              "archive_lottie_invalid",
              `Unsupported Lottie asset: ${asset.name}`,
            );
          }
        }
        assets.set(`${asset.id}@${asset.version}`, { asset, bytes: content });
      }
    }),
  );
  return { document, assets };
}

export interface PlayableVideoArchive extends PortableVideoArchive {
  resolveAsset: (asset: AssetRef) => string;
  dispose: () => void;
}
/** Blob URLs live only for the open package; dispose after replacing or closing it. */
export function createArchivePlayback(
  archive: PortableVideoArchive,
): PlayableVideoArchive {
  const urls = new Map<string, string>();
  try {
    for (const [key, item] of archive.assets)
      urls.set(
        key,
        URL.createObjectURL(
          new Blob([Uint8Array.from(item.bytes).buffer], {
            type: item.asset.mimeType,
          }),
        ),
      );
  } catch (error) {
    for (const url of urls.values()) URL.revokeObjectURL(url);
    throw error;
  }
  return {
    ...archive,
    resolveAsset(asset) {
      const url = urls.get(`${asset.id}@${asset.version}`);
      if (!url)
        throw new VideoArchiveError(
          "archive_asset_unavailable",
          `Asset unavailable: ${asset.name}`,
        );
      return url;
    },
    dispose() {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    },
  };
}
