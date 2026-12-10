/** Node-only entry: never re-export this module from the browser entry. */
import { createHash } from "node:crypto";
import { parseDocument, type VideoDocument } from "@prompthon/promeo-contracts";
export function fixedRenderSnapshot(input: unknown): {
  document: VideoDocument;
  sha256: string;
} {
  const document = structuredClone(parseDocument(input));
  return {
    document,
    sha256: createHash("sha256").update(JSON.stringify(document)).digest("hex"),
  };
}
export async function renderComposition(
  options: Parameters<typeof import("@remotion/renderer").renderMedia>[0],
) {
  const { renderMedia } = await import("@remotion/renderer");
  return renderMedia(options);
}
