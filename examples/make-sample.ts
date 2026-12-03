import { writeFile } from "node:fs/promises";
import { zipSync, strToU8 } from "fflate";
import {
  addNode, assertLayerPlacement, children, createDocument, defaultLayer, defaultSegment, scenes,
  updateNode, validateGraph, VIDEO_KINDS,
} from "../packages/contracts/src/index.js";

let document = createDocument("Signal Study", null, "promeo-signal-study");
document = updateNode(document, document.graph.rootIssueId, {
  background: "#0b221e",
  locale: "en",
});
const scene = scenes(document.graph)[0]!.issue.id;
document = updateNode(document, scene, { name: "Signal Study", durationInFrames: 360 });
const baseLayer = children(document.graph, scene, VIDEO_KINDS.layer)[0]!.id;
document = updateNode(document, baseLayer, { name: "Backdrop" });
const artwork = addNode(document, VIDEO_KINDS.layer, defaultLayer("Artwork", 1), scene);
const typography = addNode(artwork.document, VIDEO_KINDS.layer, defaultLayer("Typography", 2), scene);
const captions = addNode(typography.document, VIDEO_KINDS.layer, defaultLayer("Captions", 3), scene);
document = captions.document;

const chapters = [
  { title: "Signal Study", caption: "AN EXPERIMENT IN COLOR AND MOTION", ink: "#79f3bd", paper: "#123a32" },
  { title: "Make room\\nfor motion.", caption: "FORM 02   /   COLOR STUDY", ink: "#cdd5ff", paper: "#282954" },
  { title: "Keep the\\ncut yours.", caption: "EDITED IN PROMEO", ink: "#f2dfa8", paper: "#3c341c" },
];

for (const [index, item] of chapters.entries()) {
  const placement = { startFrame: index * 120, durationInFrames: 120 };
  const segments = [
    { layer: baseLayer, type: "shape" as const, name: "Color field", x: 0, y: 0,
      width: 1920, height: 1080, background: item.paper, color: item.paper },
    { layer: artwork.issue.id, type: "shape" as const, name: "Orbit", x: 1120, y: 125,
      width: 720, height: 720, shape: "ellipse" as const, color: item.ink,
      background: item.ink, opacity: 0.95 },
    { layer: typography.issue.id, type: "text" as const, name: item.title.replace("\\n", " "),
      text: item.title.replace("\\n", "\n"), x: 116, y: 310, width: 1270, height: 500,
      color: "#f4faf6", fontSize: 162, fontWeight: 700, lineHeight: 1 },
    { layer: captions.issue.id, type: "text" as const, name: "Caption",
      text: item.caption, x: 130, y: 196, width: 1340, height: 90, fontSize: 41,
      color: item.ink, fontWeight: 600, letterSpacing: 5 },
  ];
  for (const { layer, type, ...appearance } of segments) {
    document = addNode(document, VIDEO_KINDS.segment, {
      ...defaultSegment(type), ...appearance, ...placement,
    }, layer).document;
  }
}

validateGraph(document.graph);
assertLayerPlacement(document.graph);
await writeFile(
  new URL("signal-study.prompthon.zip", import.meta.url),
  zipSync({ "document.json": strToU8(JSON.stringify(document)) }),
);
