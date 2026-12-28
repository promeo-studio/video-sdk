/** Generate a portable Chinese practice file without a Team, network requests or viewer data. */
import { writeFile } from "node:fs/promises";
import {
  createDocument,
  projectData,
  scenes,
  updateNode,
  captureField,
  enableCapture,
  type SheetBlock,
} from "../packages/contracts/src/index.js";
import { encodeVideoArchive } from "../packages/encoder/src/index.js";

const original = createDocument("Promeo · 互动答题示例");
projectData(original.graph).locale = "zh";
const blocks: SheetBlock[] = [
  {
    blockId: "title",
    prototypeId: "rich_text",
    schemaVersion: 1,
    preset: {
      markdown:
        "这是一份本地练习。选完后点击「完成」，先看第一题的答案。点击「继续」查看完整清单。最后一题只做调查。",
    },
  },
  {
    blockId: "truth",
    prototypeId: "survey_yes_no",
    schemaVersion: 1,
    preset: {
      question: "1. 同一题调换选项顺序之后，仍然可以合并统计吗？",
      required: true,
      correctIndex: 0,
    },
  },
  {
    blockId: "choice",
    prototypeId: "survey_multi_choice",
    schemaVersion: 1,
    preset: {
      question: "2. 哪两项需要保持稳定，才能正确合并统计？",
      required: true,
      options: ["题目 ID", "选项 ID", "页面顺序", "选项位置"],
      correctIndices: [0, 1],
    },
  },
  {
    blockId: "survey",
    prototypeId: "survey_single_choice",
    schemaVersion: 1,
    preset: {
      question: "3. 你更喜欢什么时候看到答案？",
      required: false,
      options: ["本页完成后", "全部播放结束后", "不需要揭晓"],
    },
  },
];
const draft = enableCapture(
  updateNode(original, scenes(original.graph)[0]!.issue.id, {
    name: "答题与回顾",
    durationInFrames: 0,
    completionRequirements: ["all-required-captures"],
    sheet: { sheetId: "practice", revision: 1, blocks },
  }),
  { capture: "Local", reveal: "OnProjectComplete", resubmission: "Once" },
);
const items = scenes(draft.graph)[0]!.data.sheet!.blocks;
captureField(items[1]!)!.overrides.reveal = "OnPageComplete";
captureField(items[3]!)!.overrides.reveal = "Never";
const blob = await encodeVideoArchive(draft, () => {
  throw new Error("No assets expected");
});
await writeFile(
  new URL("./Promeo-Capture.promeo", import.meta.url),
  new Uint8Array(await blob.arrayBuffer()),
);
