import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import {
  addNode,
  createDocument,
  defaultScene,
  duration,
  parseDocument,
  referencedAssets,
  requiresLogin,
  scenes,
  updateNode,
  VIDEO_KINDS,
  type SceneSheet,
  type SheetBlock,
  type VideoDocument,
} from "../packages/contracts/src/index.js";
import { encodeVideoArchive, readVideoArchive, repackVideoArchive } from "../packages/encoder/src/index.js";
import { directorySize, SceneDirectory, SceneLockNotice } from "../packages/player/src/scene-directory.js";
import { sheetPlacement, sheetTarget } from "../packages/player/src/scene-dock.js";
import {
  captureSnapshot,
  completion,
  initialProgress,
  reachablePage,
  scenePercent,
} from "../packages/player/src/scene-progress.js";
import { VideoPlayer } from "../packages/player/src/index.js";

const sample = () => readFile(new URL("../examples/scenes.promeo", import.meta.url));
const field: SheetBlock = {
  blockId: "f",
  prototypeId: "free_text_input",
  schemaVersion: 1,
  preset: { label: "Private prompt", required: true },
};
const plain: SheetBlock = {
  blockId: "text",
  prototypeId: "rich_text",
  schemaVersion: 1,
  preset: { markdown: "Public text" },
};
const sheet = (...blocks: SheetBlock[]): SceneSheet => ({ sheetId: "page", revision: 1, blocks });
function project(...blocks: SheetBlock[]) {
  const d = createDocument();
  return updateNode(d, scenes(d.graph)[0]!.issue.id, { durationInFrames: 0, sheet: sheet(...blocks) });
}
const noAsset = () => {
  throw new Error("unexpected asset");
};

test("v2 derives the two panel presences and does not advance media time across reading pages", async () => {
  const { document: d, metadata, assets } = await readVideoArchive(await sample());
  assert.equal(d.schemaVersion, 2);
  assert.deepEqual(
    scenes(d.graph).map((s) => [s.hasVideo, !!s.data.sheet, s.startFrame, s.endFrame]),
    [
      [false, true, 0, 0],
      [true, true, 0, 90],
      [false, true, 90, 90],
      [true, false, 90, 135],
    ],
  );
  assert.equal(duration(d.graph), 135);
  assert.equal(metadata?.kandas?.sheets, 3);
  assert.ok(metadata?.kandas?.prototypes.includes("promeo@1"));
  assert.equal(referencedAssets(d.graph).length, 1);
  const child = await readVideoArchive(assets.get("observation@1")!.bytes);
  assert.equal(scenes(child.document.graph).length, 2);
  assert.ok(scenes(child.document.graph).every((s) => !s.hasVideo));
  const archive = await readVideoArchive(await sample());
  assert.deepEqual((await readVideoArchive(await repackVideoArchive(archive))).document, d);
});

test("a pure text project fits both extensions and never calls the resolver", async () => {
  const d = project(plain);
  const blob = await encodeVideoArchive(d, noAsset);
  for (const ext of ["prv", "promeo"])
    assert.deepEqual((await readVideoArchive(new File([blob], "lesson." + ext))).document, d);
  assert.equal(requiresLogin(scenes(d.graph)[0]!.data), false);
  assert.equal(completion(scenes(d.graph)[0]!.data, false, initialProgress()).ready, true);
});

test("sheet integrity, ID/version, asset pins and references are checked on read", async () => {
  const archive = unzipSync(await sample());
  assert.match(strFromU8(archive["document.json"]!), /sheetRef/);
  assert.doesNotMatch(strFromU8(archive["document.json"]!), /轮到你了/);
  for (const path of ["sheets/reflect.json", "assets/observation/1"]) {
    await assert.rejects(readVideoArchive(zipSync({ ...archive, [path]: strToU8("{}") })));
    const missing = { ...archive };
    delete missing[path];
    await assert.rejects(readVideoArchive(zipSync(missing)));
  }
  const withoutHeader = { ...archive };
  delete withoutHeader["metadata.json"];
  await assert.rejects(readVideoArchive(zipSync(withoutHeader)), { code: "archive_metadata_missing" });
  const metadata = JSON.parse(strFromU8(archive["metadata.json"]!));
  metadata.kandas.prototypes = [];
  await assert.rejects(
    readVideoArchive(zipSync({ ...archive, "metadata.json": strToU8(JSON.stringify(metadata)) })),
  );
});

test("invalid authoring cannot silently disable gates, alias answers or supply unsafe paths", () => {
  assert.throws(() => parseDocument({ ...project(field), schemaVersion: 1 }));
  assert.throws(() => parseDocument(project(field, field)));
  assert.throws(() => parseDocument(project({ ...field, prototypeId: "promeo" })));
  for (const changes of [
    { completionRequirements: ["unsupported"] },
    { sheet: { ...sheet(field), sheetId: "../file" } },
    { layout: { direction: "horizontal", videoRatio: 0.1, videoFirst: true } },
    { sheet: undefined },
    { sheetRef: { sheetId: "other" } },
  ]) {
    const d = project(field);
    assert.throws(() => parseDocument(updateNode(d, scenes(d.graph)[0]!.issue.id, changes)));
  }
  const d = project(field);
  assert.throws(() =>
    parseDocument(
      addNode(d, VIDEO_KINDS.scene, { ...defaultScene("other", 1), sheet: sheet(plain) }, d.graph.rootIssueId)
        .document,
    ),
  );
});

test("Capture login is independent of the completion requirement, including optional fields", () => {
  const optional = { ...field, preset: { ...field.preset, required: false } };
  const scene = scenes(project(optional).graph)[0]!.data;
  assert.ok(requiresLogin(scene));
  assert.ok(completion(scene, false, initialProgress()).ready);
  assert.ok(requiresLogin({ ...scene, sheet: sheet({ ...plain, metadata: { captureKey: "custom" } }) }));
  assert.ok(requiresLogin({ ...scene, sheet: sheet({ ...plain, prototypeId: "unknown_extension" }) }));
});

test("media and enabled hard requirements compose with AND; zero and false are valid responses", async () => {
  const source = (await readVideoArchive(await sample())).document;
  const scene = scenes(source.graph)[1]!.data;
  const progress = initialProgress();
  scene.sheet!.blocks.push(field, { ...field, blockId: "opt", preset: { required: false } });
  scene.completionRequirements = ["all-nested-projects", "all-required-captures"];
  assert.deepEqual(
    completion(scene, true, progress).pending.map((b) => b.blockId),
    ["case", "f"],
  );
  progress.completed.add("case");
  progress.answers.set("f", "   ");
  assert.equal(completion(scene, true, progress).pending.length, 1);
  progress.answers.set("f", 0);
  assert.equal(completion(scene, true, progress).ready, false);
  progress.ended = true;
  assert.equal(completion(scene, true, progress).ready, true);
  progress.answers.set("f", false);
  assert.equal(completion(scene, true, progress).ready, true);
  assert.deepEqual(captureSnapshot("s", scene, progress).entries, [
    { address: { surfaceId: "s", sheetId: "explore", blockId: "f", key: "responseText" }, value: false },
  ]);
  assert.ok(!JSON.stringify(source).includes("responseText"));
});

test("the Sheet snaps to the nearest normalized edge without changing the video ratio", () => {
  for (const [x, y, side, direction, videoFirst] of [
    [0.1, 0.4, "left", "horizontal", false],
    [0.8, 0.3, "right", "horizontal", true],
    [0.6, 0.1, "top", "vertical", false],
    [0.4, 0.95, "bottom", "vertical", true],
  ] as const) {
    assert.equal(sheetTarget(x, y), side);
    assert.deepEqual(sheetPlacement(side), { direction, videoFirst });
  }
  assert.equal(sheetTarget(-0.01, 0.5), null);
  assert.equal(sheetTarget(0.5, 1.01), null);
});

test("the initial session check shows neither login nor protected Sheet content or video", async () => {
  const require = createRequire(new URL("../packages/player/package.json", import.meta.url));
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const render = (document: VideoDocument): string =>
    renderToStaticMarkup(createElement(VideoPlayer, { document, resolveAsset: noAsset }));
  const html = render(project(field));
  assert.match(html, /正在加载课程/);
  assert.match(html, /class="pr-toolbar"/);
  assert.match(html, /data-split="false".*class="pr-sheet pr-loading"/);
  assert.doesNotMatch(html, /class="pr-sheet pr-auth"|登录后继续|pr-video pr-video-locked|role="separator"/);
  assert.doesNotMatch(html, /Private prompt|<article|<textarea/);
  const mixed = (await readVideoArchive(await sample())).document;
  const scene = scenes(mixed.graph)[1]!;
  const gated = updateNode(mixed, scene.issue.id, {
    order: -1,
    sheet: sheet(field),
    layout: { direction: "vertical", videoFirst: false, videoRatio: 0.42 },
  });
  const locked = render(gated);
  assert.match(locked, /data-split="true" data-vertical="true" data-video-first="false"/);
  assert.match(
    locked,
    /class="pr-video" aria-busy="true".*role="separator".*class="pr-sheet pr-loading"/,
  );
  assert.doesNotMatch(locked, /登录后可播放视频|登录后继续|class="pr-sheet pr-auth"/);
  assert.match(locked, /aria-label="下一页"[^>]*disabled=""/);
  assert.doesNotMatch(locked, /Private prompt|<article|<video|<div class="pr-screen"|aria-label="播放"/);
  assert.match(render(project(plain)), /Public text/);
});

test("scene percentages use only required work, preserve replay and reverse when a field is emptied", async () => {
  const { document } = await readVideoArchive(await sample());
  const [intro, split, capture, video] = scenes(document.graph);
  const state = initialProgress();
  assert.equal(scenePercent(intro!), 0);
  assert.equal(scenePercent(intro!, state), 0);
  state.passed = true;
  assert.equal(scenePercent(intro!, state), 100);
  state.played = 40;
  assert.equal(scenePercent(split!, state), 20);
  state.frame = 89;
  assert.equal(scenePercent(split!, state), 20);
  state.ended = true;
  assert.equal(scenePercent(video!, state), 100);
  assert.equal(scenePercent(split!, state), 50);
  state.completed.add("case");
  assert.equal(scenePercent(split!, state), 100);
  const [a, b] = capture!.data.sheet!.blocks.filter((block) => block.preset.required);
  const reply = initialProgress();
  reply.answers.set(a!.blockId, "text");
  assert.equal(scenePercent(capture!, reply), 50);
  reply.answers.set(b!.blockId, false);
  assert.equal(scenePercent(capture!, reply), 100);
  reply.answers.set(a!.blockId, " ");
  assert.equal(scenePercent(capture!, reply), 50);
});

test("directory jumps can revisit a passed path but stop at any incomplete or edited page", () => {
  const states = [initialProgress(), initialProgress(), initialProgress(), undefined];
  assert.equal(reachablePage(0, true, states), 1);
  states[1]!.passed = true;
  states[2]!.passed = true;
  assert.equal(reachablePage(0, true, states), 3);
  assert.equal(reachablePage(0, false, states), 0);
  states[2]!.passed = false;
  assert.equal(reachablePage(0, true, states), 2);
  assert.equal(reachablePage(3, true, states), 3);
});

test("the directory keeps a readable minimum and caps its width at half the workspace", () => {
  assert.equal(directorySize(800).width, 216);
  assert.equal(directorySize(1200).width, 276);
  assert.equal(directorySize(1920).width, 310);
  assert.equal(directorySize(1200, 80).width, 180);
  assert.equal(directorySize(1200, 452).width, 452);
  assert.equal(directorySize(801, 452).width, 400);
});

test("the dock keeps future scenes locked but exposes their requirements by keyboard or click", async () => {
  const require = createRequire(new URL("../packages/player/package.json", import.meta.url));
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { document } = await readVideoArchive(await sample());
  const state = initialProgress();
  state.ended = true;
  const markup = renderToStaticMarkup(
    createElement(SceneDirectory, {
      name: "Lesson",
      locale: "zh-CN",
      parents: [],
      directory: { visible: true, id: "toc", resize() {} },
      index: 1,
      limit: 1,
      ordered: scenes(document.graph),
      states: [undefined, state],
      select() {},
    }),
  );
  assert.match(markup, /aria-current="page"/);
  assert.match(
    markup,
    /role="separator"[^>]+tabindex="0"[^>]+aria-label="调整目录宽度"[^>]+aria-controls="toc"/,
  );
  assert.match(markup, /50%/);
  assert.equal(markup.match(/data-locked="true" aria-expanded="false"/g)?.length, 2);
  assert.doesNotMatch(markup, /<button[^>]+disabled=""/);
  assert.doesNotMatch(markup, /轮到你了/);
});

test("lock explanations list only outstanding video, project and capture requirements and protect login", async () => {
  const require = createRequire(new URL("../packages/player/package.json", import.meta.url));
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { document } = await readVideoArchive(await sample());
  const [, split, form] = scenes(document.graph);
  const progress = initialProgress();
  const message = (scene: typeof split, current = true, loginRequired = false, locale = "zh-CN"): string =>
    renderToStaticMarkup(createElement(SceneLockNotice, { scene, progress, current, loginRequired, locale }));
  assert.match(message(split), /观察与判断.*播完本节视频.*对照样本与参考答案.*完成并返回/);
  progress.completed.add("case");
  assert.doesNotMatch(message(split), /对照样本与参考答案/);
  assert.match(message(split, true, false, "en"), /Finish watching the video/);
  progress.completed.clear();
  progress.ended = true;
  assert.doesNotMatch(message(split), /播完本节视频/);
  assert.match(message(split), /对照样本与参考答案/);
  for (const locked of [message(form, false), message(form, true, true)]) {
    assert.match(locked, /个人记录.*登录/);
    assert.doesNotMatch(locked, /核对的观察|时间范围/);
  }
  assert.match(message(form), /核对的观察.*时间范围/);
  progress.answers.set("review", false);
  assert.doesNotMatch(message(form), /时间范围/);
  assert.match(message(form), /核对的观察/);
});

test("the scene footer uses the presentation controls across video, reading and sign-in screens", async () => {
  const require = createRequire(new URL("../packages/player/package.json", import.meta.url));
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const render = (document: VideoDocument): string =>
    renderToStaticMarkup(createElement(VideoPlayer, { document, resolveAsset: noAsset }));
  const { document } = await readVideoArchive(await sample());
  const split = scenes(document.graph)[1]!;
  const video = render(updateNode(document, split.issue.id, { order: -1 }));
  assert.match(video, /class="pr-grip".*aria-label="移动课程面板"/);
  assert.doesNotMatch(video, />对调<|>上下</);
  assert.doesNotMatch(render(document), /class="pr-grip"/);
  const footer = (html: string) => {
    assert.equal(html.match(/class="pr-footer promeo-deck"/g)?.length, 1);
    const bar = html.split('class="pr-footer promeo-deck"')[1]!;
    assert.match(
      bar,
      /data-nav-kind="page".*aria-label="上一页".*data-nav-indicator="page".*aria-label="下一页"/,
    );
    assert.match(bar, /class="promeo-tools".*aria-label="全屏"/);
    return bar;
  };
  const controls = footer(video);
  const intro = render(document);
  assert.match(intro, /class="pr-ready".*下一页已解锁/);
  assert.match(footer(intro), /data-next-page="true"[^>]*><span>下一页<\/span>/);
  assert.doesNotMatch(video, /class="pr-ready"/);
  assert.doesNotMatch(render(project(plain)), /class="pr-ready"|data-next-page="true"/);
  assert.match(
    controls,
    /class="promeo-seek".*class="promeo-transport".*data-nav-kind="page".*data-nav-kind="step".*class="promeo-tools".*class="promeo-dwell"/,
  );
  assert.match(controls, /aria-label="上一段动画".*data-nav-indicator="step"><span>Animation <\/span>1 \/ 2.*aria-label="下一段动画"/);
  assert.match(controls, /aria-label="下一页"[^>]+disabled=""/);
  assert.equal(video.match(/class="promeo-seek"/g)?.length, 1);
  for (const page of [render(project(plain)), render(project(field))]) {
    assert.doesNotMatch(footer(page), /promeo-seek|promeo-transport|data-nav-kind="step"|promeo-dwell/);
  }
});
