import {
  createDocument, createIssue, defaultLayer, defaultScene, defaultSegment, parseDocument,
  updateNode, segments, VIDEO_KINDS, type AssetRef, type VideoDocument, type ProjectData,
} from "@prompthon/promeo-contracts";
import type { PortableVideoArchive } from "./archive.js";
import { movieTypes } from "./formats.js";

export async function mediaAsset(bytes: Uint8Array<ArrayBuffer>, name: string, mimeType: string): Promise<AssetRef> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
  return { id: crypto.randomUUID(), version: crypto.randomUUID(), name, mimeType, size: bytes.length, sha256 };
}

export interface ImportedPage {
  title: string;
  asset: AssetRef;
  bytes: Uint8Array;
}

export function slideArchive(name: string, width: number, height: number, pages: ImportedPage[], locale: string): PortableVideoArchive {
  if (!pages.length) throw new Error("This presentation contains no visible slides.");
  const document = createDocument(name);
  const graph = document.graph;
  // Populate the new graph once. Repeated addNode would clone the entire deck per shape.
  graph.issues = graph.issues.filter(i => i.id === graph.rootIssueId);
  graph.edges = [];
  const markers: NonNullable<ProjectData["interactionMarkers"]> = {};
  const assets = new Map<string, {asset: AssetRef; bytes: Uint8Array}>();
  const fps = 30;
  // The linear timeline and MP4 have a readable fallback. A manual/timed slide
  // show advances directly between the stills without adding this duration.
  const durationInFrames = fps * 4;
  for (const [order, {title, asset, bytes}] of pages.entries()) {
    const scene = createIssue(VIDEO_KINDS.scene, {...defaultScene(title, order, fps), durationInFrames});
    const layer = createIssue(VIDEO_KINDS.layer, defaultLayer("Slide"));
    const image = createIssue(VIDEO_KINDS.segment, {
      ...defaultSegment("image", fps), name: title, durationInFrames, asset, x: 0, y: 0, width, height,
      props: {promeoSlide: true},
    });
    graph.issues.push(scene, layer, image);
    graph.edges.push(
      { prerequisiteId: scene.id, dependentId: graph.rootIssueId },
      { prerequisiteId: layer.id, dependentId: scene.id },
      { prerequisiteId: image.id, dependentId: layer.id },
    );
    const id = crypto.randomUUID();
    markers[id] = {id, sceneId: scene.id, localFrame: 0, kind: "pause"};
    assets.set(asset.id + "@" + asset.version, {asset, bytes});
  }
  const result = updateNode(document, graph.rootIssueId, {
    width, height, locale, fps, background: "#ffffff", interactionMarkers: markers,
  });
  return {document: parseDocument(result), assets};
}

export const localMovieRenderer = {id: "promeo.local-movie", version: "0.1.0"};
export function movieDocument(name: string, width: number, height: number, seconds: number, locale: string) {
  const fps = 30;
  const durationInFrames = Math.max(1, Math.ceil(seconds * fps));
  let document = createDocument(name);
  const {graph} = document;
  const scene = graph.issues.find(i => i.kind === VIDEO_KINDS.scene)!;
  const layer = graph.issues.find(i => i.kind === VIDEO_KINDS.layer)!;
  const movie = createIssue(VIDEO_KINDS.segment, {
    ...defaultSegment("video", fps), name, x: 0, y: 0, width, height, durationInFrames, renderer: localMovieRenderer,
    props: {promeoMovie: true},
  });
  graph.issues.push(movie);
  graph.edges.push({prerequisiteId: movie.id, dependentId: layer.id});
  document = updateNode(document, scene.id, {name, durationInFrames});
  return {document: parseDocument(updateNode(document, graph.rootIssueId,
    {width, height, locale, fps, background: "#000000"})), segmentId: movie.id};
}

// Materialize the movie only on explicit Save. No blob URL or local renderer leaves the player.
export async function portableMovie(document: VideoDocument, segmentId: string, file: Blob, name: string, seconds: number) {
  if (file.size > 550 * 1024 * 1024) throw new Error("The video exceeds the 550 MiB project asset limit.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const extension = name.split(".").pop()?.toLowerCase() as keyof typeof movieTypes;
  const type = file.type.startsWith("video/") ? file.type :
    Object.hasOwn(movieTypes, extension) ? movieTypes[extension] : "video/mp4";
  const asset = await mediaAsset(bytes, name, type);
  asset.durationSeconds = seconds;
  const renderer = defaultSegment("video").renderer;
  const result = updateNode(document, segmentId, {asset, renderer});
  // Split segments share the same source. Materialize the bytes only once.
  for (const {data} of segments(result.graph)) {
    if (data.type === "video" && data.renderer.id === localMovieRenderer.id) {
      data.asset = asset;
      data.renderer = renderer;
    }
  }
  return {document: parseDocument(result), assets: new Map([[asset.id + "@" + asset.version, {asset, bytes}]])};
}
