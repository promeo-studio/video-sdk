import {
  clone,
  defaultSegment,
  projectData,
  type VideoDocument,
  type SegmentData,
} from "@prompthon/promeo-contracts";
import { insertSegment, addLayer } from "./commands.js";
export const templateList = [
  { id: "chart", name: "增长曲线", category: "Charts", color: "#90d0b3" },
  {
    id: "explain",
    name: "一个想法，三个步骤",
    category: "Explainers",
    color: "#bdb5f5",
  },
  { id: "logo", name: "Prompthon · 汇聚", category: "Logo", color: "#ff995e" },
  {
    id: "showcase",
    name: "把作品带上舞台",
    category: "Showcase",
    color: "#8bbbec",
  },
];
export function applyTemplate(
  doc: VideoDocument,
  sceneId: string,
  template: string,
) {
  const p = projectData(doc.graph);
  let next = clone(doc);
  const add = (patch: Partial<SegmentData>) => {
    const layer = addLayer(next, sceneId),
      d = {
        ...defaultSegment(patch.type ?? "text", p.fps),
        durationInFrames: Math.max(1, Math.round(p.fps * 8)),
        ...patch,
      };
    next = insertSegment(layer.document, layer.issue.id, d).document;
  };
  add({
    type: "shape",
    name: "背景",
    x: 0,
    y: 0,
    width: p.width,
    height: p.height,
    color: "#14161d",
  });
  if (template === "chart") {
    add({
      text: "每一步，都算数",
      x: p.width * 0.08,
      y: p.height * 0.1,
      fontSize: p.width * 0.055,
      width: p.width * 0.8,
      height: p.height * 0.15,
    });
    [38, 62, 85, 100].forEach((n, i) =>
      add({
        type: "shape",
        name: `柱形 ${i + 1}`,
        x: p.width * (0.15 + i * 0.19),
        y: p.height * (0.82 - n * 0.0055),
        width: p.width * 0.1,
        height: p.height * n * 0.0055,
        color: "#90d0b3",
        enter: {
          type: "scale",
          durationInFrames: 25,
          delayInFrames: i * 8,
          ease: "spring",
        },
      }),
    );
  }
  if (template === "explain") {
    add({
      text: "从想法到作品",
      x: p.width * 0.08,
      y: p.height * 0.1,
      fontSize: p.width * 0.055,
    });
    ["发现问题", "一起创造", "分享成果"].forEach((text, i) =>
      add({
        text: `0${i + 1}\n${text}`,
        x: p.width * (0.08 + i * 0.31),
        y: p.height * 0.4,
        width: p.width * 0.27,
        height: p.height * 0.4,
        fontSize: p.width * 0.036,
        color: "#c6bfff",
        background: "#242530",
        borderRadius: 24,
        enter: {
          type: "slide-up",
          durationInFrames: 25,
          delayInFrames: i * 15,
          ease: "out",
        },
      }),
    );
  }
  if (template === "logo") {
    add({
      type: "shape",
      name: "光环",
      shape: "ellipse",
      x: p.width * 0.32,
      y: p.height * 0.13,
      width: p.width * 0.36,
      height: p.height * 0.64,
      color: "#ff995e",
      enter: {
        type: "scale",
        durationInFrames: 40,
        delayInFrames: 0,
        ease: "spring",
      },
    });
    add({
      text: "P",
      align: "center",
      color: "#14161d",
      x: p.width * 0.32,
      y: p.height * 0.2,
      width: p.width * 0.36,
      height: p.height * 0.5,
      fontSize: p.height * 0.4,
    });
    add({
      text: "PROMPTHON",
      align: "center",
      x: 0,
      y: p.height * 0.8,
      width: p.width,
      height: p.height * 0.15,
      fontSize: p.width * 0.045,
      letterSpacing: 12,
      enter: {
        type: "fade",
        durationInFrames: 20,
        delayInFrames: 25,
        ease: "smooth",
      },
    });
  }
  if (template === "showcase") {
    add({
      text: "MAKE IT\nHAPPEN.",
      x: p.width * 0.07,
      y: p.height * 0.17,
      width: p.width * 0.85,
      height: p.height * 0.6,
      fontSize: p.width * 0.12,
      color: "#8bbbec",
      enter: {
        type: "wipe",
        durationInFrames: 35,
        delayInFrames: 0,
        ease: "out",
      },
    });
    add({
      text: "PROMPTHON / 原创作品展示",
      x: p.width * 0.08,
      y: p.height * 0.86,
      fontSize: p.width * 0.022,
      width: p.width * 0.8,
      height: p.height * 0.1,
    });
  }
  return next;
}
