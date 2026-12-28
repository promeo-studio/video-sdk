import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import test from "node:test";
import {
  PROMEO_EXTENSION,
  PROMEO_EXTENSIONS,
  PROMEO_MIME,
  PROMEO_SHORT_EXTENSION,
} from "../packages/encoder/src/index.js";

const wrapper = new URL("../wrapper/", import.meta.url);
const icons = new URL("../packages/encoder/icons/", import.meta.url);
const type = JSON.parse(readFileSync(new URL("file-type.json", wrapper), "utf8"));

test("the desktop file type covers both project extensions and excludes generic ZIP", () => {
  assert.deepEqual(type.extensions, [".prv", ".promeo"]);
  assert.deepEqual(type.extensions, PROMEO_EXTENSIONS);
  assert.equal(type.extension, PROMEO_EXTENSION);
  assert.equal(type.shortExtension, PROMEO_SHORT_EXTENSION);
  assert.equal(type.mimeType, PROMEO_MIME);
});

test("the encoder ships distinct native project and player icons for both platforms", () => {
  for (const { icon, applicationIcon } of [type.macOS, type.windows]) {
    const document = readFileSync(new URL(icon, wrapper));
    const player = readFileSync(new URL(applicationIcon, wrapper));
    assert.notEqual(basename(icon), basename(applicationIcon));
    assert.ok(!document.equals(player), icon);
    for (const path of [icon, applicationIcon]) {
      const copy = readFileSync(new URL(basename(path), icons));
      assert.ok(copy.equals(readFileSync(new URL(path, wrapper))), path);
    }
  }
});

test("document icons include Finder list sizes and Windows Explorer sizes", () => {
  const icns = readFileSync(new URL(type.macOS.icon, wrapper));
  assert.equal(icns.toString("ascii", 0, 4), "icns");
  assert.equal(icns.readUInt32BE(4), icns.length);
  const tags = new Set<string>();
  for (let offset = 8; offset < icns.length; ) {
    const length = icns.readUInt32BE(offset + 4);
    assert.ok(length > 8 && offset + length <= icns.length);
    tags.add(icns.toString("ascii", offset, offset + 4));
    offset += length;
  }
  // Plain PNG payloads in icp4/icp5 produced corrupted 16 and 32 px Finder icons.
  for (const tag of ["ic04", "ic05", "ic11", "ic12", "ic10"]) assert.ok(tags.has(tag), tag);

  const ico = readFileSync(new URL(type.windows.icon, wrapper));
  const sizes = [16, 32, 64, 128, 256];
  assert.equal(ico.readUInt32LE(0), 0x00010000);
  assert.equal(ico.readUInt16LE(4), sizes.length);
  for (const [index, size] of sizes.entries()) {
    const entry = 6 + index * 16;
    assert.equal(ico[entry] || 256, size);
    assert.equal(ico[entry + 1] || 256, size);
    const start = ico.readUInt32LE(entry + 12);
    const end = start + ico.readUInt32LE(entry + 8);
    const png = readFileSync(new URL(`brand/promeo-document-${size}.png`, wrapper));
    assert.ok(ico.subarray(start, end).equals(png), `${size}px`);
  }
});
