import { createRequire } from "node:module";

import assert from "node:assert/strict";
import test from "node:test";
import { navigatePresentation, PresentationNavigation, presentationShortcut } from "../packages/player/src/presentation-navigation.js";

const sizes = [1, 4, 5, 3] as const;
const at = (page: number, build: number, auto = false) => ({ page, build, auto });

test("direct page moves skip all builds and land at the first build in either direction", () => {
  assert.deepEqual(navigatePresentation(at(1, 1), sizes, "page", 1), {page:2, build:0, still:false});
  assert.deepEqual(navigatePresentation(at(2, 3), sizes, "page", -1), {page:1, build:0, still:false});
  assert.equal(navigatePresentation(at(0, 0), sizes, "page", -1), null);
  assert.equal(navigatePresentation(at(3, 0), sizes, "page", 1), null);
});

test("step moves preserve manual build sequencing including page edges and static cover", () => {
  assert.deepEqual(navigatePresentation(at(0, 0), sizes, "step", 1), {page:1, build:0, still:false});
  assert.deepEqual(navigatePresentation(at(1, 0), sizes, "step", 1), {page:1, build:1, still:false});
  assert.deepEqual(navigatePresentation(at(1, 1), sizes, "step", -1), {page:1, build:0, still:true});
  assert.deepEqual(navigatePresentation(at(2, 0), sizes, "step", -1), {page:1, build:3, still:true});
  assert.deepEqual(navigatePresentation(at(2, 4), sizes, "step", 1), {page:3, build:0, still:false});
  assert.equal(navigatePresentation(at(3, 2), sizes, "step", 1), null);
  assert.deepEqual(navigatePresentation(at(1, 2, true), sizes, "page", 1), {page:2, build:0, still:false});
});

test("arrow shortcuts distinguish pages from steps and preserve Page Up and Page Down", () => {
  for (const [key, kind, direction] of [
    ["ArrowUp", "page", -1], ["ArrowDown", "page", 1],
    ["ArrowLeft", "step", -1], ["ArrowRight", "step", 1],
    ["PageUp", "page", -1], ["PageDown", "page", 1],
  ] as const) assert.deepEqual(presentationShortcut({key}), {kind, direction});
  assert.equal(presentationShortcut({key:"ArrowDown", ctrlKey:true}), null);
  assert.equal(presentationShortcut({key:"ArrowRight", repeat:true}), null);
  assert.equal(presentationShortcut({key:"ArrowUp", isComposing:true}), null);
  assert.equal(presentationShortcut({key:"Escape"}), null);
});

test("a presentation with page titles exposes an initially closed page directory", () => {
  const requirePlayerPeer = createRequire(new URL("../packages/player/package.json", import.meta.url));
  const React = requirePlayerPeer("react") as typeof import("react");
  const { renderToStaticMarkup } = requirePlayerPeer("react-dom/server") as typeof import("react-dom/server");
  const markup = renderToStaticMarkup(React.createElement(PresentationNavigation, {
    position: at(1, 2), buildsPerPage: sizes, onMove() {},
    pageTitles: ["Cover", "About", "Mountain", "FDE"], onSelectPage() {},
  }));
  assert.match(markup, /aria-expanded="false"/);
  assert.match(markup, /aria-controls="[^"]+"/);
  assert.doesNotMatch(markup, /<i data-page-progress/);
});

test("every supplied directory percentage has a matching bar, including unread pages", () => {
  const peer = createRequire(new URL("../packages/player/package.json", import.meta.url));
  const React = peer("react") as typeof import("react");
  const { renderToStaticMarkup } = peer("react-dom/server") as typeof import("react-dom/server");
  const markup = renderToStaticMarkup(React.createElement(PresentationNavigation, {
    position: at(1, 2), buildsPerPage: sizes, onMove() {}, onSelectPage() {},
    pageTitles: ["Cover", "About", "Mountain", "FDE"], pageProgress: [100, 54, 0],
  }));
  const bars = [...markup.matchAll(/<small>(\d+)%<\/small><i data-page-progress="" aria-hidden="true"><i style="width:(\d+)%"/g)];
  assert.deepEqual(bars.map(m => [Number(m[1]), Number(m[2])]), [[100, 100], [54, 54], [0, 0], [0, 0]]);
});

test("the Player exports a presentation surface for a picture and docked directory", async () => {
  const exports = await import("../packages/player/src/presentation-navigation.js");
  assert.equal(typeof exports.PresentationSurface, "function");
});

test("compact navigation puts the directory on the page counter and keeps separate authored builds", () => {
  const peer = createRequire(new URL("../packages/player/package.json", import.meta.url));
  const React = peer("react") as typeof import("react");
  const { renderToStaticMarkup } = peer("react-dom/server") as typeof import("react-dom/server");
  const render = (counts: number[]) => renderToStaticMarkup(React.createElement(PresentationNavigation, {
    position: at(0, 0), buildsPerPage: counts, onMove() {}, compact: true, keyboardShortcuts: true,
    pageTitles: ["Cover", "Details"], onSelectPage() {},
  }));
  for (const markup of [render([1, 1]), render([1, 4])]) {
    assert.match(markup, /aria-label="Show pages · 1 \/ 2" aria-expanded="false"/);
    assert.match(markup, /aria-keyshortcuts="ArrowUp PageUp" aria-label="Previous page" title="Previous page \(↑ \/ Page Up\)"/);
    assert.match(markup, /aria-keyshortcuts="ArrowDown PageDown" aria-label="Next page" title="Next page \(↓ \/ Page Down\)"/);
    assert.equal(markup.match(/data-nav-indicator="page"/g)?.length, 1);
  }
  assert.doesNotMatch(render([1, 1]), /data-nav-kind="step"/);
  assert.match(render([1, 4]), /aria-keyshortcuts="ArrowRight" aria-label="Next step"/);
});
