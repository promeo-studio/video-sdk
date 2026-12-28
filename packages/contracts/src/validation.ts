import { captureField, captureModes, revealModes, submissionModes, supportsCapture, choiceKinds } from "./capture.js";
import { blockAsset } from "./sheet.js";
import { studioClip, validStudioClip } from "./studio-clip.js";
import {
  VIDEO_KINDS,
  VIDEO_PROTOCOL_VERSION,
  type AssetRef,
  type LayerData,
  type ProjectData,
  type SceneData,
  type SegmentData,
  type VideoChange,
  type VideoDocument,
  type VideoGraph,
} from "./types.js";
import { nodeData, parentId, projectData, scenes } from "./graph.js";
import { resolveInteractionMarkers } from "./interaction-markers.js";

export class VideoValidationError extends Error {
  constructor(
    readonly code: string,
    message = code,
  ) {
    super(message);
    this.name = "VideoValidationError";
  }
}
function assert(condition: unknown, code: string): asserts condition {
  if (!condition) throw new VideoValidationError(code);
}
const integer = (n: unknown, min = 0, max = 1e9) =>
  Number.isSafeInteger(n) && Number(n) >= min && Number(n) <= max;
const finite = (n: unknown, min = -1e9, max = 1e9) =>
  typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
const renderer = (r: unknown) => {
  const ref = r as { id?: unknown; version?: unknown } | null;
  return (
    ref &&
    typeof ref.id === "string" &&
    /^[a-z0-9][a-z0-9._-]*$/.test(ref.id) &&
    typeof ref.version === "string" &&
    /^\d+\.\d+\.\d+$/.test(ref.version)
  );
};
export function validateJson(
  value: unknown,
  depth = 0,
  budget = { nodes: 0 },
): void {
  assert(depth < 40 && ++budget.nodes < 250000, "video_data_too_complex");
  if (value === null || typeof value === "boolean") return;
  if (typeof value === "string") {
    assert(value.length <= 2_000_000, "video_text_too_large");
    return;
  }
  if (typeof value === "number") {
    assert(Number.isFinite(value), "video_number_invalid");
    return;
  }
  assert(typeof value === "object" && value !== null, "video_json_invalid");
  for (const [key, v] of Object.entries(value)) {
    assert(
      !["__proto__", "constructor", "prototype"].includes(key),
      "video_property_invalid",
    );
    validateJson(v, depth + 1, budget);
  }
}
export function validateAsset(value: unknown): asserts value is AssetRef {
  assert(value && typeof value === "object", "video_asset_invalid");
  const a = value as AssetRef;
  assert(
    typeof a.id === "string" &&
      a.id.length > 0 &&
      a.id.length <= 200 &&
      typeof a.version === "string" &&
      a.version.length > 0 &&
      a.version.length <= 200,
    "video_asset_identity_invalid",
  );
  assert(
    /^[a-f0-9]{64}$/.test(a.sha256) &&
      integer(a.size, 1) &&
      typeof a.mimeType === "string" &&
      typeof a.name === "string",
    "video_asset_evidence_invalid",
  );
  if (a.durationSeconds !== undefined)
    assert(
      finite(a.durationSeconds, 0.001, 86400),
      "video_asset_duration_invalid",
    );
}
const record = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v);
const identifier = (v: unknown) => typeof v === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,255}$/.test(v);

function validateSceneSheet(scene: SceneData, sheets: Set<string>) {
  const { sheet, layout, completionRequirements: requirements } = scene;
  assert(!("sheetRef" in scene), "video_sheet_not_hydrated");
  if (sheet === undefined) {
    assert(!layout && !requirements, "video_sheet_missing");
    return;
  }
  const only = (value: object, keys: string[]) => Object.keys(value).every(k => keys.includes(k));
  assert(record(sheet) && only(sheet, ["sheetId","revision","title","blocks","metadata"]) && identifier(sheet.sheetId) && !sheets.has(sheet.sheetId) &&
    integer(sheet.revision) && Array.isArray(sheet.blocks) && sheet.blocks.length <= 1000 &&
    (sheet.title === undefined || (record(sheet.title) && only(sheet.title, ["default","translations"]) &&
      typeof sheet.title.default === "string" && sheet.title.default.length >= 1 && sheet.title.default.length <= 4000 &&
      (sheet.title.translations === undefined || (record(sheet.title.translations) &&
        Object.values(sheet.title.translations).every(v => typeof v === "string" && v.length <= 4000))))) &&
    (sheet.metadata === undefined || record(sheet.metadata)), "video_sheet_invalid");
  sheets.add(sheet.sheetId);
  if (layout !== undefined)
    assert(layout && ["horizontal", "vertical"].includes(layout.direction) &&
      typeof layout.videoFirst === "boolean" && finite(layout.videoRatio, 0.2, 0.8), "video_layout_invalid");
  if (requirements !== undefined)
    assert(Array.isArray(requirements) && requirements.every(r =>
      r === "all-required-captures" || r === "all-nested-projects") &&
      new Set(requirements).size === requirements.length, "video_requirement_invalid");
  const blocks = new Set<string>();
  for (const b of sheet.blocks) {
    assert(record(b) && only(b, ["blockId","prototypeId","schemaVersion","preset","metadata"]) && identifier(b.blockId) && !blocks.has(b.blockId) && identifier(b.prototypeId) &&
      integer(b.schemaVersion, 1) && record(b.preset) &&
      (b.metadata === undefined || record(b.metadata)) &&
      (b.metadata?.captureKey === undefined || identifier(b.metadata.captureKey)) &&
      (b.preset.required === undefined || typeof b.preset.required === "boolean"), "video_block_invalid");
    blocks.add(b.blockId);
    const asset = blockAsset(b);
    if (asset !== undefined) {
      validateAsset(asset);
      assert(identifier(asset.id) && identifier(asset.version), "video_sheet_asset_invalid");
    }
    if (b.prototypeId === "promeo")
      assert(b.schemaVersion === 1 && asset && /\.(prv|promeo)$/i.test(asset.name), "video_nested_project_missing");
    if (b.prototypeId === "image" || b.prototypeId === "audio")
      assert(asset?.mimeType.startsWith(b.prototypeId + "/"), "video_sheet_media_missing");
  }
}

export function validateGraph(graph: VideoGraph): void {
  validateJson(graph);
  assert(
    graph &&
      Array.isArray(graph.issues) &&
      Array.isArray(graph.edges) &&
      integer(graph.revision, 1),
    "video_graph_invalid",
  );
  assert(
    graph.issues.length <= 10000 && graph.edges.length <= 10000,
    "video_graph_too_large",
  );
  const nodes = new Map(graph.issues.map((i) => [i.id, i]));
  assert(nodes.size === graph.issues.length, "video_duplicate_node");
  const root = nodes.get(graph.rootIssueId);
  assert(
    root?.kind === "root" &&
      graph.issues.filter((i) => i.kind === "root").length === 1,
    "video_root_invalid",
  );
  const p = projectData(graph);
  assert(
    p &&
      typeof p.name === "string" &&
      p.name.length > 0 &&
      p.name.length <= 240,
    "video_project_name_invalid",
  );
  assert(
    integer(p.width, 16, 7680) &&
      integer(p.height, 16, 7680) &&
      finite(p.fps, 1, 120) &&
      typeof p.locale === "string",
    "video_dimensions_invalid",
  );
  assert(
    typeof p.background === "string" &&
      !/url\s*\(|expression\s*\(/i.test(p.background) &&
      typeof p.description === "string",
    "video_project_style_invalid",
  );
  const parents = new Map<string, string>();
  for (const edge of graph.edges) {
    assert(
      nodes.has(edge.prerequisiteId) &&
        nodes.has(edge.dependentId) &&
        edge.prerequisiteId !== graph.rootIssueId,
      "video_edge_invalid",
    );
    assert(!parents.has(edge.prerequisiteId), "video_multiple_parents");
    parents.set(edge.prerequisiteId, edge.dependentId);
  }
  if (p.captureDefaults !== undefined) {
    const defaults = p.captureDefaults;
    assert(record(defaults) && captureModes.includes(defaults.capture) &&
      revealModes.includes(defaults.reveal) && submissionModes.includes(defaults.resubmission),
      "video_capture_policy_invalid");
  }
  const questions = new Set<string>();
  const sheetIds = new Set<string>();
  for (const issue of graph.issues) {
    assert(
      typeof issue.id === "string" &&
        issue.id.length > 0 &&
        issue.id.length <= 240 &&
        issue.path === issue.id &&
        integer(issue.revision, 1),
      "video_issue_identity_invalid",
    );
    if (issue.id === graph.rootIssueId) continue;
    const envelope = issue.metadata.airdrieType as unknown as {
      version: string;
      data: unknown;
    };
    assert(envelope?.version === "1", "video_node_version_unsupported");
    const data = nodeData(issue),
      parent = nodes.get(parents.get(issue.id)!);
    assert(parent, "video_parent_required");
    if (issue.kind === VIDEO_KINDS.scene) {
      assert(parent.kind === "root", "video_scene_parent_invalid");
      const s = data as SceneData;
      validateSceneSheet(s, sheetIds);
      for (const block of s.sheet?.blocks ?? []) {
        const field = captureField(block);
        if (!p.captureDefaults || !supportsCapture(block)) {
          assert(field === undefined, "video_capture_not_enabled");
          continue;
        }
        assert(field && identifier(field.questionId) && !questions.has(field.questionId), "video_question_id_invalid");
        questions.add(field.questionId);
        const {optionsById, optionOrder, answerKey, overrides, referenceAnswer} = field;
        assert(record(overrides) && Object.entries(overrides).every(([key,mode]) => {
          const modes: Record<string,readonly string[]> = {
            capture: captureModes, reveal: revealModes, resubmission: submissionModes
          };
          return Object.hasOwn(modes,key) && (mode === "Inherit" || modes[key].includes(mode));
        }), "video_capture_override_invalid");
        const choice = choiceKinds.has(block.prototypeId);
        assert(record(optionsById) && Array.isArray(optionOrder) &&
          optionOrder.length === Object.keys(optionsById).length &&
          new Set(optionOrder).size === optionOrder.length &&
          optionOrder.length <= 1000 && (choice ? optionOrder.length >= 2 : !optionOrder.length) &&
          (block.prototypeId !== "survey_yes_no" || optionOrder.length === 2) &&
          optionOrder.every(k => identifier(k) && Object.hasOwn(optionsById,k) &&
            (typeof optionsById[k] === "string" || (record(optionsById[k]) &&
              Object.values(optionsById[k] as object).every(v => typeof v === "string")))),
          "video_capture_options_invalid");
        if (answerKey !== undefined) {
          const correct = answerKey?.correctOptionIds;
          assert(choice && Array.isArray(correct) && correct.length > 0 &&
            (block.prototypeId.endsWith("multi_choice") || correct.length === 1) &&
            new Set(correct).size === correct.length && correct.every(k => optionOrder.includes(k)),
            "video_capture_answer_invalid");
        }
        assert(referenceAnswer === undefined || (!choice && typeof referenceAnswer === "string"),
          "video_reference_answer_invalid");
      }
      assert(
        typeof s.name === "string" &&
          integer(s.durationInFrames, s.sheet ? 0 : 1) &&
          finite(s.order),
        "video_scene_invalid",
      );
      assert(
        [
          "none",
          "fade",
          "slide",
          "wipe",
          "iris",
          "flip",
          "zoom",
          "blur",
        ].includes(s.transition?.type) &&
          integer(s.transition.durationInFrames, 0, Math.max(0, s.durationInFrames - 1)),
        "video_transition_invalid",
      );
    } else if (issue.kind === VIDEO_KINDS.layer) {
      assert(
        parent.kind === "root" || parent.kind === VIDEO_KINDS.scene,
        "video_layer_parent_invalid",
      );
      const l = data as LayerData;
      assert(
        typeof l.name === "string" &&
          finite(l.order) &&
          ["visible", "muted", "locked", "magnetic"].every(
            (k) =>
              typeof (l as unknown as Record<string, unknown>)[k] === "boolean",
          ),
        "video_layer_invalid",
      );
    } else if (issue.kind === VIDEO_KINDS.segment) {
      assert(parent.kind === VIDEO_KINDS.layer, "video_segment_parent_invalid");
      validateSegment(data as SegmentData);
      const sceneId = parents.get(parent.id),
        scene = nodes.get(sceneId!);
      const d = data as SegmentData;
      if (scene?.kind === VIDEO_KINDS.scene)
        assert(
          d.startFrame + d.durationInFrames <=
            nodeData<SceneData>(scene).durationInFrames,
          "video_segment_exceeds_scene",
        );
    } else throw new VideoValidationError("video_node_kind_unsupported");
    const seen = new Set<string>();
    let current = issue.id;
    while (current !== graph.rootIssueId) {
      assert(!seen.has(current), "video_cycle");
      seen.add(current);
      assert(parents.has(current), "video_node_unreachable");
      current = parents.get(current)!;
    }
  }
  const ordered = scenes(graph);
  if (p.interactionMarkers !== undefined) {
    const markers = p.interactionMarkers;
    assert(markers && typeof markers === "object" && !Array.isArray(markers), "video_marker_invalid");
    for (const [id, marker] of Object.entries(markers)) {
      assert(marker && marker.id === id && id.length > 0 && id.length <= 240 &&
        marker.kind === "pause" && typeof marker.sceneId === "string" && marker.sceneId.length > 0 &&
        marker.sceneId.length <= 240 && integer(marker.localFrame) &&
        (marker.label === undefined || (typeof marker.label === "string" && marker.label.length <= 240)) &&
        Object.keys(marker).every(key => ["id", "sceneId", "localFrame", "label", "kind"].includes(key)), "video_marker_invalid");
    }
    const { stops } = resolveInteractionMarkers(graph, ordered);
    assert(stops.every((stop, i) => i === 0 || stop.frame !== stops[i - 1]!.frame), "video_marker_collision");
  }
  for (let index = 0; index < ordered.length; index++) {
    const s = ordered[index]!;
    if (!s.hasVideo || ordered[index + 1]?.hasVideo === false)
      assert(s.data.transition.durationInFrames === 0, "video_sheet_overlap_invalid");
    else if (index < ordered.length - 1)
      assert(
        s.data.transition.durationInFrames <
          ordered[index + 1]!.data.durationInFrames,
        "video_transition_exceeds_next_scene",
      );
    else
      assert(
        s.data.transition.durationInFrames === 0,
        "video_last_transition_invalid",
      );
  }
}
/** A scene edit may strand an existing stop. A new or moved stop must fit its owner. */
export function assertInteractionMarkerEdit(graph: VideoGraph, previous: VideoGraph) {
  const { stranded } = resolveInteractionMarkers(graph);
  if (!stranded.length) return;
  const prior = projectData(previous)?.interactionMarkers ?? {};
  for (const marker of stranded) {
    const before = prior[marker.id];
    assert(before?.sceneId === marker.sceneId && before.localFrame === marker.localFrame, "video_marker_out_of_range");
  }
}

export function assertPublishableInteractionMarkers(graph: VideoGraph) {
  assert(resolveInteractionMarkers(graph).stranded.length === 0, "video_marker_repair_required");
}

export function validateSegment(d: SegmentData): void {
  assert(
    d &&
      [
        "video",
        "image",
        "audio",
        "text",
        "caption",
        "shape",
        "lottie",
        "zoom",
        "custom",
      ].includes(d.type),
    "video_segment_type_invalid",
  );
  assert(
    integer(d.startFrame) && integer(d.durationInFrames, 1) && finite(d.order),
    "video_segment_time_invalid",
  );
  for (const field of ["x", "y", "rotation", "letterSpacing", "hue"] as const)
    assert(finite(d[field]), `video_${field}_invalid`);
  assert(
    finite(d.width, 1, 1e6) &&
      finite(d.height, 1, 1e6) &&
      finite(d.opacity, 0, 1),
    "video_transform_invalid",
  );
  assert(
    finite(d.speed, 0.1, 16) &&
      finite(d.volume, 0, 8) &&
      finite(d.sourceStartSeconds, 0, 86400),
    "video_media_settings_invalid",
  );
  assert(
    integer(d.fadeInFrames, 0, d.durationInFrames) &&
      integer(d.fadeOutFrames, 0, d.durationInFrames),
    "video_audio_fade_invalid",
  );
  for (const key of [
    "fontSize",
    "fontWeight",
    "borderRadius",
    "borderWidth",
    "shadow",
    "blur",
    "brightness",
    "contrast",
    "saturation",
    "grayscale",
    "textStroke",
    "strokeWidth",
    "progress",
  ])
    assert(
      finite(d[key as keyof SegmentData], 0, 10000),
      `video_${key}_invalid`,
    );
  assert(renderer(d.renderer), "video_renderer_invalid");
  assert(
    typeof d.text === "string" &&
      typeof d.fontFamily === "string" &&
      typeof d.color === "string" &&
      typeof d.background === "string" &&
      !/url\s*\(|expression\s*\(/i.test(d.background),
    "video_text_invalid",
  );
  assert(
    ["contain", "cover", "fill"].includes(d.fit) &&
      ["left", "center", "right"].includes(d.align),
    "video_layout_invalid",
  );
  assert(
    d.crop &&
      Object.values(d.crop).every((n) => finite(n, 0, 100)) &&
      d.crop.top + d.crop.bottom < 100 &&
      d.crop.left + d.crop.right < 100,
    "video_crop_invalid",
  );
  assert(
    d.mask &&
      ["none", "circle", "inset"].includes(d.mask.type) &&
      finite(d.mask.radius, 0, 200) &&
      finite(d.mask.x, -100, 200) &&
      finite(d.mask.y, -100, 200),
    "video_mask_invalid",
  );
  assert(
    d.counter &&
      typeof d.counter.enabled === "boolean" &&
      finite(d.counter.value) &&
      integer(d.counter.decimals, 0, 6) &&
      typeof d.counter.prefix === "string" &&
      typeof d.counter.suffix === "string",
    "video_counter_invalid",
  );
  assert(
    d.zoom &&
      ["in", "out", "in-out", "shake"].includes(d.zoom.type) &&
      finite(d.zoom.scale, 0.1, 20) &&
      finite(d.zoom.x, -100, 200) &&
      finite(d.zoom.y, -100, 200),
    "video_zoom_invalid",
  );
  assert(
    ["freeze", "loop", "italic", "underline"].every(
      (k) => typeof (d as any)[k] === "boolean",
    ) && finite(d.lineHeight, 0.1, 10),
    "video_flags_invalid",
  );
  assert(
    typeof d.keyframes === "object" && d.keyframes !== null,
    "video_keyframes_invalid",
  );
  const keyframeLimits: Record<string, [number, number]> = {
    x: [-1e9, 1e9],
    y: [-1e9, 1e9],
    width: [1, 1e6],
    height: [1, 1e6],
    rotation: [-1e9, 1e9],
    opacity: [0, 1],
    fontSize: [1, 10000],
    letterSpacing: [-1e9, 1e9],
    blur: [0, 10000],
    brightness: [0, 10000],
    contrast: [0, 10000],
    saturation: [0, 10000],
    grayscale: [0, 100],
    hue: [-1e9, 1e9],
    progress: [0, 100],
    volume: [0, 8],
    borderRadius: [0, 10000],
    borderWidth: [0, 10000],
    shadow: [0, 10000],
    "counter.value": [-1e9, 1e9],
    "zoom.scale": [0.1, 20],
    "mask.radius": [0, 200],
  };
  assert(validStudioClip(d, validateSegment), "video_studio_clip_invalid");
  const studio = studioClip(d);
  for (const effect of studio.effects ?? []) {
    keyframeLimits[`studio.effect.${effect.id}`] = [-200, 200];
  }
  for (const mask of studio.masks ?? []) {
    Object.assign(keyframeLimits, {
      [`studio.mask.${mask.id}.x`]: [-100, 200],
      [`studio.mask.${mask.id}.y`]: [-100, 200],
      [`studio.mask.${mask.id}.size`]: [1, 300],
      [`studio.mask.${mask.id}.rotation`]: [-360, 360],
      [`studio.mask.${mask.id}.feather`]: [0, 100],
    });
  }
  for (const [property, frames] of Object.entries(d.keyframes)) {
    assert(
      property === "color" || Boolean(keyframeLimits[property]),
      "video_keyframe_property_invalid",
    );
    const positions = new Set<number>();
    for (const [id, k] of Object.entries(frames)) {
      assert(
        k.id === id &&
          integer(k.frame, -1e9, 1e9) &&
          !positions.has(k.frame),
        "video_keyframe_collision",
      );
      positions.add(k.frame);
      assert(
        (property === "color"
          ? typeof k.value === "string" &&
            /^#(?:[a-f\d]{3}|[a-f\d]{6}|[a-f\d]{8})$/i.test(k.value)
          : finite(k.value, ...keyframeLimits[property]!)) &&
          [
            "linear",
            "smooth",
            "out",
            "in",
            "back",
            "spring",
            "hold",
            "whip",
          ].includes(k.ease),
        "video_keyframe_value_invalid",
      );
      if (k.bezier)
        assert(
          k.bezier.length === 4 &&
            k.bezier.every((n) => finite(n, -10, 10)) &&
            finite(k.bezier[0], 0, 1) &&
            finite(k.bezier[2], 0, 1),
          "video_bezier_invalid",
        );
    }
  }
  for (const animation of [d.enter, d.exit])
    assert(
      animation &&
        [
          "none",
          "fade",
          "slide-up",
          "slide-left",
          "scale",
          "bounce",
          "wipe",
          "rotate",
        ].includes(animation.type) &&
        integer(animation.durationInFrames) &&
        integer(animation.delayInFrames),
      "video_animation_invalid",
    );
  for (const [id, cue] of Object.entries(d.cues)) {
    for (const word of Object.values(cue.words ?? {}))
      assert(
        typeof word.text === "string" &&
          integer(word.startFrame, cue.startFrame, cue.endFrame - 1) &&
          integer(word.endFrame, word.startFrame + 1, cue.endFrame),
        "video_caption_word_invalid",
      );
    assert(
      cue.id === id &&
        integer(cue.startFrame) &&
        integer(cue.endFrame, cue.startFrame + 1, d.durationInFrames) &&
        typeof cue.text === "string",
      "video_caption_invalid",
    );
  }
  for (const a of [
    d.asset,
    d.fontAsset,
    ...Object.values(d.sourceFiles ?? {}),
    ...Object.values(d.rendererAssets ?? {}),
  ])
    if (a) validateAsset(a);
  if (
    d.asset?.durationSeconds &&
    !d.loop &&
    !d.freeze &&
    ["video", "audio"].includes(d.type)
  ) {
    assert(
      d.sourceStartSeconds < d.asset.durationSeconds + 0.001,
      "video_media_start_outside_source",
    );
  }
}
export function parseDocument(raw: unknown): VideoDocument {
  validateJson(raw);
  const d = raw as VideoDocument;
  assert(
    d?.schemaVersion === 1 || d?.schemaVersion === 2 || d?.schemaVersion === VIDEO_PROTOCOL_VERSION,
    "video_protocol_unsupported",
  );
  assert(
    typeof d.projectId === "string" &&
      (d.teamId === null || typeof d.teamId === "string"),
    "video_document_identity_invalid",
  );
  assert(renderer(d.renderer), "video_renderer_invalid");
  validateGraph(d.graph);
  assert((d.schemaVersion === 3) === !!projectData(d.graph).captureDefaults, "video_capture_requires_v3");
  if (d.captureRelease !== undefined) {
    assert(d.schemaVersion === 3 && identifier(d.captureRelease?.id) && integer(d.captureRelease.version, 1) &&
      (d.captureRelease.modes===undefined || (Array.isArray(d.captureRelease.modes) &&
        d.captureRelease.modes.every(mode=>mode==="Anonymous" || mode==="Identified"))) &&
      (d.captureRelease.teamAccess===undefined || typeof d.captureRelease.teamAccess==="boolean"),
      "video_release_invalid");
  }
  const ordered = scenes(d.graph);
  if (d.schemaVersion === 1) assert(!ordered.some(s => s.data.sheet), "video_sheet_requires_v2");
  else assert(ordered.length > 0, "video_scene_required");
  return d;
}
export function parseChange(raw: unknown): VideoChange {
  validateJson(raw);
  const v = raw as VideoChange;
  assert(
    typeof v.requestId === "string" &&
      v.requestId.length > 0 &&
      v.requestId.length <= 200 &&
      integer(v.baseGraphRevision, 1),
    "video_change_invalid",
  );
  for (const k of [
    "createIssues",
    "updateIssues",
    "deleteIssues",
    "putEdges",
    "removeEdges",
  ] as const)
    assert(Array.isArray(v[k]) && v[k].length <= 10000, "video_change_invalid");
  return v;
}
/** Self-contained Lottie data; expressions and remote dependencies are excluded. */
export function validateLottie(value: unknown): void {
  validateJson(value);
  const d = value as any;
  assert(
    d &&
      Array.isArray(d.layers) &&
      finite(d.fr, 1, 240) &&
      finite(d.w, 1, 32768) &&
      finite(d.h, 1, 32768) &&
      finite(d.op, 1, 1e7),
    "video_lottie_invalid",
  );
  const visit = (v: any): void => {
    if (!v || typeof v !== "object") return;
    for (const [key, n] of Object.entries(v)) {
      if (key === "x" && typeof n === "string" && n.trim())
        throw new VideoValidationError("video_lottie_expressions_unsupported");
      if (key === "fPath" && typeof n === "string" && n)
        throw new VideoValidationError(
          "video_lottie_external_font_unsupported",
        );
      visit(n);
    }
  };
  visit(d);
  for (const a of d.assets ?? []) {
    if (a.p !== undefined)
      assert(
        typeof a.p === "string" &&
          /^data:image\/(png|jpeg|webp|gif);base64,/.test(a.p) &&
          !a.u,
        "video_lottie_external_media_unsupported",
      );
  }
}
