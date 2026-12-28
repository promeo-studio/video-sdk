import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { strToU8, zipSync } from "fflate";
import {
  defaultSegment, duration, importSubtitles, projectData, segments, subtitleTracks,
} from "../packages/contracts/src/index.js";
import { readVideoArchive, repackVideoArchive } from "../packages/encoder/src/index.js";
import { fileKind, mediaExtensions, movieTypes, SlideReadError } from "../packages/player/src/formats.js";
import { mediaAsset, movieDocument, portableMovie, slideArchive } from "../packages/player/src/import-document.js";
import { presentationTimeline, positionAt } from "../packages/player/src/presentation-timeline.js";
import { pptxPages } from "../packages/player/src/powerpoint.js";

// PowerPoint 2010+ also stores numeric slide IDs under each section. These
// references do not have an r:id and must never be counted as additional pages.
function sectionedDeck() {
  const ids = [2, 1, 3];
  const slides = ids.map(i => '<p:sldId id="30' + i + '" r:id="rId' + i + '"/>').join("");
  const references = ids.map(i => '<p14:sldId id="30' + i + '"/>').join("");
  const presentation = `<p:presentation
    xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
    xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">
    <p:sldIdLst>${slides}</p:sldIdLst>
    <p:sldSz cx="12192000" cy="6858000"/>
    <p:extLst><p:ext><p14:sectionLst><p14:section name="Section A">
      <p14:sldIdLst>${references}</p14:sldIdLst>
    </p14:section></p14:sectionLst></p:ext></p:extLst>
  </p:presentation>`;
  const targets = ids.map(i => '<Relationship Id="rId' + i + '" Target="slides/slide' + i + '.xml"/>');
  const parts: Record<string, Uint8Array> = {
    "ppt/presentation.xml": strToU8(presentation),
    "ppt/_rels/presentation.xml.rels": strToU8("<Relationships>" + targets.join("") + "</Relationships>"),
  };
  for (const i of ids) {
    parts["ppt/slides/slide" + i + ".xml"] = strToU8(
      `<sld show="${i === 1 ? 0 : 1}"><sp><p><t>Slide ${i}</t></p></sp></sld>`);
  }
  return parts;
}

function readDeck(parts: Record<string, Uint8Array>) {
  return pptxPages(Uint8Array.from(zipSync(parts)).buffer);
}

if (typeof globalThis.DOMParser === "undefined") {
  Object.defineProperty(globalThis, "DOMParser", {value: DOMParser, configurable: true});
  test.after(() => { Reflect.deleteProperty(globalThis, "DOMParser"); });
}

test("PPTX section references do not duplicate slides or change their order and visibility", () => {
  const result = readDeck(sectionedDeck());
  assert.deepEqual(result, {width: 1920, height: 1080, pages: [
    {index: 0, title: "Slide 2", visible: true},
    {index: 1, title: "Slide 1", visible: false},
    {index: 2, title: "Slide 3", visible: true},
  ]});
});

test("a missing PPTX slide reports its position in the main list, ignoring section references", () => {
  const parts = sectionedDeck();
  delete parts["ppt/slides/slide2.xml"];
  assert.throws(() => readDeck(parts), (e: unknown) =>
    e instanceof SlideReadError && e.reason === "missing" && e.page === 1 &&
    e.describe(false).includes("slide 1") && e.describe(true).includes("第 1 页"));
});

test("the host and SDK agree on media types without reclassifying Promeo archives", () => {
  for (const ext of Object.keys(movieTypes)) assert.equal(fileKind("test." + ext.toUpperCase()), "video");
  for (const ext of ["PPT", "pps"]) assert.equal(fileKind("talk.v2." + ext), "ppt");
  for (const ext of ["pptx", "PPSX"]) assert.equal(fileKind("talk." + ext), "pptx");
  for (const ext of ["PRV", "promeo", "prompthon.zip"]) assert.equal(fileKind("talk." + ext, "video/mp4"), "project");
  assert.equal(fileKind("", "video/mp4"), "video");
  assert.equal(fileKind("example", "application/vnd.ms-powerpoint"), "ppt");
  assert.equal(fileKind("video.mp4.txt"), "project");
  assert.equal(fileKind("x.constructor"), "project");
  assert.equal(new Set(mediaExtensions).size, mediaExtensions.length);
});

test("a PowerPoint save preserves slide order, captions and manual stops in a portable project", async () => {
  const pages = await Promise.all(["你好", "Page 2", "End"].map(async (title, index) => {
    const bytes = Uint8Array.of(1, 2, 3, index);
    return {title, bytes, asset: await mediaAsset(bytes, index + ".png", "image/png")};
  }));
  const imported = slideArchive("Deck.ppt", 1440, 1080, pages, "zh");
  const captioned = importSubtitles(imported.document, "1\n00:00:04,000 --> 00:00:06,000\nHello");
  const copy = await readVideoArchive(await repackVideoArchive(imported, captioned));
  assert.equal(copy.assets.size, 3);
  const { graph } = copy.document;
  const timeline = presentationTimeline(graph);
  assert.equal(timeline.stills, true);
  assert.deepEqual(timeline.titles, ["你好", "Page 2", "End"]);
  assert.deepEqual(timeline.counts, [1, 1, 1]);
  assert.deepEqual(timeline.holds.map(h => h.frame), [0, 120, 240]);
  assert.deepEqual(timeline.pageHolds.map(h => h.frame), [0, 120]);
  assert.equal(positionAt(timeline, 120).page, 1);
  assert.equal(duration(graph), 360);
  assert.equal(projectData(graph).width, 1440);
  assert.equal(subtitleTracks(segments(graph)).imported.length, 1);
  assert.throws(() => slideArchive("hidden.ppt", 1440, 1080, [], "en"), /no visible slides/);
});

test("saving a movie replaces the transient player renderer and embeds the media and subtitles", async () => {
  const input = new Blob([Uint8Array.of(1, 3, 7)], {type:"video/webm"});
  const {document, segmentId} = movieDocument("Recording.webm", 720, 1280, 5.5, "en");
  assert.equal(duration(document.graph), 165);
  assert.equal(segments(document.graph)[0].data.asset, undefined);
  const edited = importSubtitles(document, "1\n00:00:00,000 --> 00:00:01,000\n字幕");
  const portable = await portableMovie(edited, segmentId, input, "Recording.webm", 5.5);
  const copy = await readVideoArchive(await repackVideoArchive(portable));
  const clips = segments(copy.document.graph);
  const video = clips.find(s => s.data.type === "video")!.data;
  assert.deepEqual(video.renderer, defaultSegment("video").renderer);
  assert.equal(video.asset?.mimeType, "video/webm");
  assert.equal(video.asset?.durationSeconds, 5.5);
  assert.equal(subtitleTracks(clips).imported.length, 1);
  assert.doesNotMatch(JSON.stringify(copy.document), /local-movie|blob:|promeo-player:/);
  assert.deepEqual([...copy.assets.values()][0].bytes, Uint8Array.of(1, 3, 7));
});

test("desktop streams only requested bytes, handles suffix seeks and rejects invalid ranges", async () => {
  const { streamMovie } = createRequire(import.meta.url)("../wrapper/player/movie.cjs");
  const path = fileURLToPath(new URL("../wrapper/file-type.json", import.meta.url));
  const bytes = readFileSync(path);
  const request = (range?: string): Response => streamMovie(
    new Request("promeo-player://viewer/project/id#t=0,5", {headers: range ? {Range:range} : {}}),
    {path, size: bytes.length, mime:"video/mp4"},
  );
  const complete = request();
  assert.equal(complete.status, 200);
  assert.deepEqual(Buffer.from(await complete.arrayBuffer()), bytes);
  for (const [range, first, end] of [
    ["bytes=2-4", 2, 5], ["bytes=4-", 4, bytes.length],
    ["bytes=-3", bytes.length - 3, bytes.length], ["bytes=3-99999", 3, bytes.length],
  ] as const) {
    const response = request(range);
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-range"), "bytes " + first + "-" + (end - 1) + "/" + bytes.length);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes.subarray(first,end));
  }
  for (const range of ["none", "bytes=-", "bytes=4-2", "bytes=-0", "bytes=0-4,7-9", "bytes=99999-"]) {
    assert.equal(request(range).status, 416);
  }
});
