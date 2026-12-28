import { blockAsset } from "./sheet.js";
import {
  VIDEO_KINDS,
  type AssetRef,
  type JsonObject,
  type LayerData,
  type ProjectData,
  type SceneData,
  type ScenePlacement,
  type SegmentData,
  type SegmentPlacement,
  type VideoDocument,
  type VideoGraph,
  type VideoIssue,
} from "./types.js";

export const id = () => globalThis.crypto.randomUUID();
export const clone = <T>(value: T): T => structuredClone(value);
export function nodeData<T = SceneData | LayerData | SegmentData>(
  issue: VideoIssue,
): T {
  return (
    issue.kind === "root"
      ? issue.metadata.video
      : (issue.metadata.airdrieType as unknown as { data: T })?.data
  ) as T;
}
export function setNodeData<T>(issue: VideoIssue, data: T): VideoIssue {
  return {
    ...issue,
    title: String((data as { name?: string }).name ?? issue.title),
    metadata:
      issue.kind === "root"
        ? { ...issue.metadata, video: data as JsonObject }
        : {
            ...issue.metadata,
            airdrieType: { version: "1", data } as unknown as JsonObject,
          },
  };
}
export const projectData = (graph: VideoGraph) =>
  nodeData<ProjectData>(graph.issues.find((i) => i.id === graph.rootIssueId)!);
export const parentId = (graph: VideoGraph, childId: string) =>
  graph.edges.find((e) => e.prerequisiteId === childId)?.dependentId;
export function children(graph: VideoGraph, parent: string, kind?: string) {
  const ids = new Set(
    graph.edges
      .filter((e) => e.dependentId === parent)
      .map((e) => e.prerequisiteId),
  );
  return graph.issues
    .filter((i) => ids.has(i.id) && (!kind || i.kind === kind))
    .sort(
      (a, b) =>
        ((nodeData(a) as { order?: number }).order ?? 0) -
          ((nodeData(b) as { order?: number }).order ?? 0) ||
        a.id.localeCompare(b.id),
    );
}
export function scenes(graph: VideoGraph): ScenePlacement[] {
  // Empty editor layers do not create a second panel or consume media time.
  const parents = new Map(graph.edges.map(e => [e.prerequisiteId, e.dependentId]));
  const withClips = new Set(graph.issues.filter(i => i.kind === VIDEO_KINDS.segment)
    .map(i => parents.get(parents.get(i.id)!)));
  let frame = 0;
  return children(graph, graph.rootIssueId, VIDEO_KINDS.scene).map(
    (issue, index, all) => {
      const data = nodeData<SceneData>(issue),
        startFrame = frame,
        hasVideo = !data.sheet || withClips.has(issue.id),
        length = hasVideo ? data.durationInFrames : 0;
      frame +=
        length -
        (index < all.length - 1 ? data.transition.durationInFrames : 0);
      return {
        issue,
        data,
        startFrame,
        endFrame: startFrame + length,
        hasVideo,
      };
    },
  );
}
export function duration(graph: VideoGraph) {
  return Math.max(
    1,
    ...scenes(graph).map((s) => s.endFrame),
    ...segments(graph)
      .filter((s) => !s.scene)
      .map((s) => s.endFrame),
  );
}
export function segments(graph: VideoGraph): SegmentPlacement[] {
  const placement = new Map(scenes(graph).map((s) => [s.issue.id, s]));
  const layers = graph.issues
    .filter((i) => i.kind === VIDEO_KINDS.layer)
    .sort(
      (a, b) =>
        nodeData<LayerData>(a).order - nodeData<LayerData>(b).order ||
        a.id.localeCompare(b.id),
    );
  return layers.flatMap((layer, index) => {
    const scene = placement.get(parentId(graph, layer.id)!) ?? null,
      layerData = nodeData<LayerData>(layer);
    return children(graph, layer.id, VIDEO_KINDS.segment).map((issue) => {
      const data = nodeData<SegmentData>(issue),
        startFrame = (scene?.startFrame ?? 0) + data.startFrame;
      return {
        issue,
        data,
        layer,
        layerData,
        scene,
        startFrame,
        endFrame: startFrame + data.durationInFrames,
        z: (scene ? 0 : 10000) + index * 100 + data.order,
      };
    });
  });
}
function collectAssets(graph: VideoGraph, includeSource: boolean): AssetRef[] {
  const found = new Map<string, AssetRef>();
  const include = (asset: AssetRef) => {
    const key = `${asset.id}@${asset.version}`;
    const previous = found.get(key);
    if (previous && (previous.sha256 !== asset.sha256 || previous.size !== asset.size ||
        previous.mimeType !== asset.mimeType || previous.id !== asset.id))
      throw new Error("video_asset_reference_conflict");
    found.set(key, asset);
  };
  for (const segment of graph.issues.filter(
    (i) => i.kind === VIDEO_KINDS.segment,
  )) {
    const d = nodeData<SegmentData>(segment);
    for (const a of [
      d.asset,
      d.fontAsset,
      ...(includeSource ? Object.values(d.sourceFiles ?? {}) : []),
      ...Object.values(d.rendererAssets ?? {}),
    ])
      if (a) include(a);
  }
  for (const {data} of scenes(graph)) {
    for (const block of data.sheet?.blocks ?? []) {
      const asset = blockAsset(block);
      if (asset) include(asset);
    }
  }
  return [...found.values()];
}
export const referencedAssets = (graph: VideoGraph) =>
  collectAssets(graph, true);
export const renderingAssets = (graph: VideoGraph) =>
  collectAssets(graph, false);
export function createIssue(
  kind: string,
  data: SceneData | LayerData | SegmentData,
  actorId = "local",
  issueId = id(),
): VideoIssue {
  const now = new Date().toISOString();
  return {
    id: issueId,
    path: issueId,
    kind,
    title: data.name,
    creatorId: actorId,
    ownerId: null,
    metadata: { airdrieType: { version: "1", data } as unknown as JsonObject },
    tags: [{ key: "video.role", value: kind.split(".").at(-1)! }],
    state: { name: "active" },
    revision: 1,
    createdAt: now,
    updatedAt: now,
    createdByDelegationId: "local",
    updatedByDelegationId: "local",
  };
}
export function defaultLayer(name = "画面", order = 0): LayerData {
  return {
    body: "",
    name,
    order,
    visible: true,
    locked: false,
    muted: false,
    magnetic: false,
  };
}
export function defaultScene(name = "场景 1", order = 0, fps = 30): SceneData {
  return {
    body: "",
    name,
    order,
    durationInFrames: fps * 8,
    transition: { type: "none", durationInFrames: 0 },
  };
}
export function defaultSegment(
  type: SegmentData["type"],
  fps = 30,
): SegmentData {
  const animation = {
    type: "none" as const,
    durationInFrames: Math.round(fps * 0.5),
    delayInFrames: 0,
    ease: "smooth" as const,
  };
  return {
    body: "",
    name: {
      text: "文字",
      video: "视频",
      image: "图片",
      audio: "音频",
      caption: "字幕",
      shape: "形状",
      lottie: "Lottie",
      zoom: "镜头",
      custom: "自定义组件",
    }[type],
    type,
    startFrame: 0,
    durationInFrames: fps * 5,
    order: 0,
    x: 160,
    y: 160,
    width: 800,
    height: 400,
    rotation: 0,
    opacity: 1,
    renderer: { id: "prompthon.standard", version: "0.1.0" },
    text: "让想法成为画面",
    fontFamily: "system-ui",
    fontSize: 96,
    fontWeight: 700,
    color: "#f6f1e9",
    background: "transparent",
    align: "left",
    lineHeight: 1.2,
    letterSpacing: 0,
    italic: false,
    underline: false,
    textStroke: 0,
    textStrokeColor: "#111827",
    borderRadius: 0,
    borderWidth: 0,
    borderColor: "#ffffff",
    shadow: 0,
    blur: 0,
    brightness: 100,
    contrast: 100,
    saturation: 100,
    grayscale: 0,
    hue: 0,
    fit: "contain",
    crop: { top: 0, right: 0, bottom: 0, left: 0 },
    mask: { type: "none", radius: 75, x: 50, y: 50 },
    sourceStartSeconds: 0,
    speed: 1,
    volume: 1,
    fadeInFrames: 0,
    fadeOutFrames: 0,
    freeze: false,
    loop: false,
    shape: "rectangle",
    stroke: "#ffffff",
    strokeWidth: 0,
    progress: 100,
    enter: { ...animation },
    exit: { ...animation },
    keyframes: {},
    cues: {},
    captionStyle: "highlight",
    counter: {
      enabled: false,
      value: 100,
      decimals: 0,
      prefix: "",
      suffix: "",
    },
    zoom: { type: "in", scale: 1.5, x: 50, y: 50 },
    props: {},
  };
}
export function createDocument(
  name = "未命名视频",
  teamId: string | null = null,
  projectId = id(),
): VideoDocument {
  const rootId = `video-root:${projectId}`,
    now = new Date().toISOString();
  const root: VideoIssue = {
    id: rootId,
    path: rootId,
    kind: "root",
    title: name,
    creatorId: "local",
    ownerId: "local",
    metadata: {
      video: {
        name,
        width: 1920,
        height: 1080,
        fps: 30,
        locale: "zh",
        background: "#14161d",
        description: "",
        interactionMarkers: {},
      },
    },
    tags: [],
    state: { name: "active" },
    revision: 1,
    createdAt: now,
    updatedAt: now,
    createdByDelegationId: "local",
    updatedByDelegationId: "local",
  };
  const scene = createIssue(VIDEO_KINDS.scene, defaultScene()),
    layer = createIssue(VIDEO_KINDS.layer, defaultLayer());
  return {
    schemaVersion: 1,
    projectId,
    teamId,
    renderer: { id: "prompthon.standard", version: "0.1.0" },
    graph: {
      applicationId: `video:${projectId}`,
      rootIssueId: rootId,
      revision: 1,
      issues: [root, scene, layer],
      edges: [
        { prerequisiteId: scene.id, dependentId: rootId },
        { prerequisiteId: layer.id, dependentId: scene.id },
      ],
    },
  };
}
export function addNode(
  document: VideoDocument,
  kind: string,
  data: SceneData | LayerData | SegmentData,
  parent: string,
) {
  const next = clone(document),
    issue = createIssue(kind, data);
  if (next.schemaVersion === 1 && "sheet" in data && data.sheet) next.schemaVersion = 2;
  delete next.captureRelease;
  next.graph.issues.push(issue);
  next.graph.edges.push({ prerequisiteId: issue.id, dependentId: parent });
  return { document: next, issue };
}
export function updateNode(
  document: VideoDocument,
  issueId: string,
  patch: Record<string, unknown>,
) {
  const next = clone(document);
  if (next.schemaVersion === 1 && patch.sheet) next.schemaVersion = 2;
  delete next.captureRelease;
  next.graph.issues = next.graph.issues.map((i) =>
    i.id === issueId ? setNodeData(i, { ...nodeData(i), ...patch }) : i,
  );
  return next;
}
export function removeNode(document: VideoDocument, issueId: string) {
  const next = clone(document),
    ids = new Set([issueId]);
  let size = 0;
  while (size !== ids.size) {
    size = ids.size;
    for (const edge of next.graph.edges)
      if (ids.has(edge.dependentId)) ids.add(edge.prerequisiteId);
  }
  next.graph.issues = next.graph.issues.filter((i) => !ids.has(i.id));
  next.graph.edges = next.graph.edges.filter(
    (e) => !ids.has(e.prerequisiteId) && !ids.has(e.dependentId),
  );
  return next;
}
