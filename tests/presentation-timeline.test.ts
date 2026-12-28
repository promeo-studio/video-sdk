import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { addNode, createDocument, defaultScene, projectData, scenes, updateNode, VIDEO_KINDS } from "../packages/contracts/src/index.js";
import { readVideoArchive } from "../packages/player/src/archive.js";
import { playbackStops, positionAt, presentationTarget, presentationTimeline } from "../packages/player/src/presentation-timeline.js";
import { navigatePresentation } from "../packages/player/src/presentation-navigation.js";

function deck() {
  const first = createDocument("Talk");
  const base = addNode(first, VIDEO_KINDS.scene, defaultScene("About", 1), first.graph.rootIssueId).document;
  const [a,b] = scenes(base.graph);
  const markers = Object.fromEntries([39,17,39,61,83].map((frame, i) =>
    ["m"+i, { id: "m"+i, kind: "pause", sceneId: (i ? b! : a!).issue.id, localFrame: frame }]));
  return updateNode(base, base.graph.rootIssueId, {interactionMarkers: markers});
}

test("a deck uses scene-local marker ends and its original project clock in both directions", () => {
  const doc = deck(), t = presentationTimeline(doc.graph);
  const start = scenes(doc.graph)[1]!.startFrame;
  assert.deepEqual(t.counts, [1, 4]);
  assert.equal(t.titles[1], "About");
  assert.deepEqual(presentationTarget(t,1,0,false), {frame:start,animate:true});
  assert.deepEqual(presentationTarget(t,1,1,false), {frame:start+18,animate:true});
  assert.deepEqual(presentationTarget(t,1,1,true), {frame:start+39,animate:false});
  assert.deepEqual(positionAt(t,start+17), {page:1,build:0,auto:false});
  for(const frame of [18,25,39]) assert.equal(positionAt(t,start+frame).build,1);
  assert.equal(positionAt(t,start+84).build,3);
  const previous = navigatePresentation(positionAt(t,start),t.counts,"step",-1)!;
  assert.deepEqual(presentationTarget(t,previous.page,previous.build,previous.still),{frame:39,animate:false});
});

test("steps use the authored scene during an overlap and do not invent extra stops", async () => {
  const {document: doc} = await readVideoArchive(await readFile(new URL("../examples/interactive-sections.prompthon.zip",import.meta.url)));
  const t = presentationTimeline(doc.graph);
  assert.deepEqual(t.counts, [1,2]);
  assert.deepEqual(t.holds.map(s=>s.frame),[240,270]);
  assert.deepEqual(positionAt(t,240),{page:1,build:0,auto:false});
  const [first] = scenes(doc.graph);
  const changed = updateNode(doc,doc.graph.rootIssueId,{interactionMarkers:{
    hold:{id:"hold",kind:"pause",sceneId:first!.issue.id,localFrame:240},
  }});
  assert.equal(positionAt(presentationTimeline(changed.graph),240).page,0);
});

test("ordinary video offers page navigation and optional holds without editing its graph", () => {
  const input = deck();
  const doc = updateNode(input,input.graph.rootIssueId,{interactionMarkers:{}});
  const t = presentationTimeline(doc.graph), start = t.pages[1]!.startFrame;
  assert.equal(t.hasMarkers,false);
  assert.deepEqual(t.counts,[1,1]);
  assert.deepEqual(t.holds.map(s=>s.frame),[start-1,t.lastFrame]);
  assert.deepEqual(playbackStops(t, 3).map(s => s.frame), [start - 1]);
  assert.deepEqual(presentationTarget(t,1,0,false),{frame:start,animate:false});
  assert.deepEqual(projectData(doc.graph).interactionMarkers,{});
});

test("a timed hold waits once per completed page while manual advance keeps every build", () => {
  const input = deck();
  const third = addNode(input, VIDEO_KINDS.scene, defaultScene("End", 2), input.graph.rootIssueId).document;
  const timeline = presentationTimeline(third.graph);
  const second = timeline.pages[1]!.startFrame;
  assert.deepEqual(playbackStops(timeline, 0), []);
  for (const seconds of [1, 5, 15]) {
    assert.deepEqual(playbackStops(timeline, seconds).map(s => s.frame), [39, second + 83]);
  }
  assert.deepEqual(playbackStops(timeline, Infinity).map(s => s.frame),
    [39, second + 17, second + 39, second + 61, second + 83]);
  assert.equal(presentationTimeline(third.graph).lastFrame, timeline.lastFrame);
});

test("offline HTML, web and desktop import the package viewer, including deck and caption controls", async () => {
  const entry = await import("../packages/player/src/index.js");
  const peer = createRequire(new URL("../packages/player/package.json", import.meta.url));
  const React = peer("react") as typeof import("react");
  const {renderToStaticMarkup} = peer("react-dom/server") as typeof import("react-dom/server");
  const markup = renderToStaticMarkup(React.createElement(entry.ProjectViewer,{sample:new Blob()}));
  assert.match(markup,/Open project/);
  assert.match(markup,/video\/\*/);
  for (const ext of [".prv", ".promeo", ".mp4", ".mov", ".ppt", ".pptx"]) assert.ok(markup.includes(ext));
  for(const name of ["../skills/promeo-render/preview.jsx","../examples/player/main.tsx","../wrapper/player/main.tsx"]){
    const source = await readFile(new URL(name,import.meta.url),"utf8");
    assert.match(source,/import \{[^}]*\bProjectViewer\b[^}]*\} from "@prompthon\/video-player"/);
    assert.match(source,/<ProjectViewer\b/);
  }
  const player=renderToStaticMarkup(React.createElement(entry.PresentationPlayer,{document:deck(),resolveAsset:()=>""}));
  assert.match(player,/data-promeo-presentation-navigation/);
  assert.match(player,/data-promeo-page-directory/);
  assert.match(player,/data-dwell="Infinity"/);
  assert.match(player,/data-promeo-picture/);
  assert.match(player,/data-nav-kind="step"/);
  assert.match(player,/aria-label="播放进度"/);
  assert.match(player,/aria-label="播放"/);
  assert.match(player,/aria-label="全屏"/);
  assert.match(player,/aria-label="每页停留 · ∞ · 手动继续"/);
  assert.doesNotMatch(player,/切换到连续播放|切换到逐步演示|data-mode=/);
  const source = deck();
  const english = updateNode(source, source.graph.rootIssueId, {locale: "en"});
  const translated = renderToStaticMarkup(React.createElement(entry.PresentationPlayer, {document: english, resolveAsset:()=>""}));
  assert.match(translated,/aria-label="Timeline"/);
  assert.match(translated,/aria-label="Play"/);
  assert.match(translated,/aria-label="Full screen"/);
  assert.match(translated,/aria-label="Page hold · ∞ · Manual advance"/);
  const uninterrupted = renderToStaticMarkup(React.createElement(entry.PresentationPlayer, {
    document: english, resolveAsset:()=>"", interactiveStops:false,
  }));
  assert.match(uninterrupted,/aria-label="Page hold · 0s · No hold"/);
  assert.doesNotMatch(uninterrupted,/Switch to presentation mode|data-mode=/);
});

test("a title deck with an unmarked ending previews readable titles without changing playback holds", async () => {
  const { buildStory } = await import("../skills/promeo-render/storyboard.mjs");
  const project = buildStory({ title: "Talk", slides: [{title: "Cover", pause: true}, {title: "End"}] });
  const timeline = presentationTimeline(project.graph);
  assert.equal(timeline.pages[0]!.previewFrame, 10);
  assert.deepEqual(presentationTarget(timeline, 1, 0, false), {frame:106, animate:false});
  assert.deepEqual(presentationTarget(timeline, 0, 0, false), {frame:0, animate:true});
  assert.deepEqual(timeline.holds.map(h => h.frame), [89]);
  assert.equal(timeline.lastFrame, 191);
});
