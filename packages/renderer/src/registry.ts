import type { ComponentType } from "react";
import {
  segments,
  studioClip,
  STUDIO_RENDERER_KEY,
  type AssetResolver,
  type SegmentData,
  type VideoDocument,
} from "@prompthon/promeo-contracts";
export interface SegmentRendererProps {
  data: SegmentData;
  frame: number;
  fps: number;
  resolveAsset: AssetResolver;
}
export type RendererRegistry = Readonly<
  Record<string, ComponentType<SegmentRendererProps>>
>;
export function missingRenderers(
  document: VideoDocument,
  registry: RendererRegistry = {},
) {
  return [
    ...new Set(
      segments(document.graph)
        .flatMap((s) => [s.data, ...(studioClip(s.data).compound ?? []).map((child) => child.data)])
        .map((d) => `${d.renderer.id}@${d.renderer.version}`)
        .filter((k) => k !== "prompthon.standard@0.1.0" && k !== STUDIO_RENDERER_KEY && !registry[k]),
    ),
  ];
}
