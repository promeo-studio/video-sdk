/** Generate a self-contained exercise for the v2 player, with no user data. */
import { writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  addNode,
  children,
  createDocument,
  defaultScene,
  defaultSegment,
  scenes,
  updateNode,
  VIDEO_KINDS,
  type SheetBlock,
  type JsonObject,
} from "../packages/contracts/src/index.js";
import { encodeVideoArchive, PROMEO_MIME } from "../packages/encoder/src/index.js";

function block(blockId: string, prototypeId: string, preset: JsonObject): SheetBlock {
  return { blockId, prototypeId, schemaVersion: 1, preset };
}
const text = (id: string, markdown: string) =>
  block(id, "rich_text", { format: "markdown", markdown, html: "" });
const sheet = (sheetId: string, title: string, ...blocks: SheetBlock[]) => ({
  sheetId,
  title: { default: title },
  revision: 1,
  blocks,
});
const empty = () => {
  throw new Error("Unexpected asset");
};
let child = createDocument("观察练习");
child = updateNode(child, scenes(child.graph)[0].issue.id, {
  name: "对照样本",
  durationInFrames: 0,
  sheet: sheet(
    "example",
    "哪一句更容易验证？",
    text("a", "**A**　最近客户等待的时间很长。"),
    text("b", "**B**　本周 20 次问询中，有 8 次等待超过 10 分钟。"),
  ),
});
child = addNode(
  child,
  VIDEO_KINDS.scene,
  {
    ...defaultScene("参考答案", 1),
    durationInFrames: 0,
    sheet: sheet(
      "answer",
      "观察可以复核",
      text("why", "B 写出了样本、时间范围与判断标准。回到主工程后，试着改写自己的例子。"),
    ),
  },
  child.graph.rootIssueId,
).document;
const bytes = new Uint8Array(await (await encodeVideoArchive(child, empty)).arrayBuffer());
const asset = {
  id: "observation",
  version: "1",
  name: "观察练习.prv",
  size: bytes.length,
  mimeType: PROMEO_MIME,
  sha256: createHash("sha256").update(bytes).digest("hex"),
};
const nested = { ...block("case", "promeo", { caption: "对照样本与参考答案" }), metadata: { asset } };
let project = createDocument("从现象到证据");
const focus = scenes(project.graph)[0].issue.id;
project = updateNode(project, focus, {
  name: "观察与判断",
  order: 1,
  durationInFrames: 90,
  completionRequirements: ["all-nested-projects"],
  sheet: sheet(
    "explore",
    "先看事实，再下判断",
    text("intro", "看完旁边的动画，再打开下方的练习。你可以随时返回，播放位置会保留。"),
    nested,
    text(
      "detail",
      "### 记录时的三个问题\n- 发生在什么时候？\n- 一共观察了多少次？\n- 其中多少次符合你的标准？",
    ),
    text("further", "### 哪些细节可以省略？\n如果一句形容词不能帮助另一个人核对记录，就先把它删掉。"),
    text("note", "### 样本和结论\n避免把一天的观察直接推广到全年。把时间范围写在结论旁边，方便回头验证。"),
    text("review", "### 读一遍自己的记录\n把记录交给另一位同学，他能重复你的判断吗？"),
  ),
});
const layer = children(project.graph, focus, VIDEO_KINDS.layer)[0].id;
for (const [index, caption] of ["观察", "计数", "验证"].entries()) {
  project = addNode(
    project,
    VIDEO_KINDS.segment,
    {
      ...defaultSegment("text"),
      text: caption,
      name: caption,
      x: 100,
      y: 320,
      width: 1720,
      height: 440,
      fontSize: 206,
      color: "#83f3be",
      startFrame: index * 30,
      durationInFrames: 30,
    },
    layer,
  ).document;
}
project = updateNode(project, project.graph.rootIssueId, {
  interactionMarkers: { observe: { id: "observe", kind: "pause", sceneId: focus, localFrame: 29 } },
});
project = addNode(
  project,
  VIDEO_KINDS.scene,
  {
    ...defaultScene("导读", 0),
    durationInFrames: 0,
    sheet: sheet(
      "welcome",
      "从现象到证据",
      text("read", "### 这节课只练一件事\n把模糊的感受改写成可以核对的观察。"),
      text("outline", "- 看一段三步演示\n- 打开对照练习，查看两个样本\n- 登录后写下你自己的观察"),
    ),
  },
  project.graph.rootIssueId,
).document;
project = addNode(
  project,
  VIDEO_KINDS.scene,
  {
    ...defaultScene("个人记录", 2),
    durationInFrames: 0,
    completionRequirements: ["all-required-captures"],
    sheet: sheet(
      "reflect",
      "轮到你了",
      block("answer", "long_text_input", {
        label: "写下一条可以核对的观察",
        placeholder: "本周……",
        required: true,
      }),
      block("review", "survey_yes_no", { question: "记录中有时间范围吗？", required: true }),
    ),
  },
  project.graph.rootIssueId,
).document;
const summary = addNode(
  project,
  VIDEO_KINDS.scene,
  { ...defaultScene("回顾", 3), durationInFrames: 45 },
  project.graph.rootIssueId,
);
const track = addNode(
  summary.document,
  VIDEO_KINDS.layer,
  { body: "", name: "标题", order: 0, visible: true, locked: false, muted: false, magnetic: false },
  summary.issue.id,
);
project = addNode(
  track.document,
  VIDEO_KINDS.segment,
  {
    ...defaultSegment("text"),
    text: "让事实可以被核对。",
    x: 100,
    y: 320,
    width: 1720,
    height: 440,
    fontSize: 130,
    color: "#83f3be",
    durationInFrames: 45,
  },
  track.issue.id,
).document;
const blob = await encodeVideoArchive(project, () => bytes);
await writeFile(new URL("scenes.promeo", import.meta.url), new Uint8Array(await blob.arrayBuffer()));
