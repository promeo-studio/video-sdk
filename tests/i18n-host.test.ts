import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createDocument } from "../packages/contracts/src/index.js";
import { translate, systemLocale } from "../packages/editor-ui/src/i18n.js";
import { VideoEditor } from "../packages/editor-ui/src/editor.js";
import { localProjectSnapshot } from "../packages/studio-core/src/index.js";
import type { StudioHost } from "../packages/studio-core/src/index.js";
const require = createRequire(
    new URL("../packages/editor-ui/package.json", import.meta.url),
  ),
  React = require("react"),
  { renderToStaticMarkup } = require("react-dom/server");
test("locale resolution and translated UI preserve project JSON and capability boundaries", () => {
  assert.equal(systemLocale("zh-Hant"), "zh-CN");
  assert.equal(systemLocale("fr-CA"), "en");
  assert.equal(translate("Scene / layer", "zh-CN"), "场景 / 图层");
  assert.equal(
    translate("Selected: {count}", "zh-CN", { count: 2 }),
    "已选择 2 个",
  );
  const document = createDocument("视频"),
    before = JSON.stringify(document),
    snapshot = localProjectSnapshot(document),
    host: StudioHost = {
      scope: "standalone-fixture",
      label: "Local workspace",
      capabilities: {
        history: true,
        publication: false,
        teamCollaboration: false,
        localPaths: false,
        rendererRegistration: false,
      },
      projects: {
        list: async () => ({ items: [] }),
        create: async () => snapshot,
        get: async () => snapshot,
        apply: async () => snapshot,
        history: async () => ({ items: [] }),
        restore: async () => snapshot,
        watch: () => () => {},
      },
      assets: {
        list: async () => ({ items: [] }),
        importFile: async () => {
          throw new Error("Unused");
        },
        access: async () => {
          throw new Error("Unused");
        },
      },
    };
  const en = renderToStaticMarkup(
      React.createElement(VideoEditor, {
        initial: document,
        host,
        locale: "en",
      }),
    ),
    zh = renderToStaticMarkup(
      React.createElement(VideoEditor, {
        initial: document,
        host,
        locale: "zh-CN",
      }),
    );
  assert.match(en, /Export MP4/);
  assert.match(zh, /导出 MP4/);
  assert.ok(en.includes("视频"));
  assert.ok(zh.includes("视频"));
  assert.ok(!en.includes(">Publish<"));
  assert.equal(JSON.stringify(document), before);
  assert.equal(document.teamId, null);
});
