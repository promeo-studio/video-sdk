import test from "node:test";
import assert from "node:assert/strict";
import { resolveAssetUrls } from "../packages/editor-ui/src/asset-urls.js";
import type { AssetRef } from "../packages/contracts/src/index.js";
const assets: AssetRef[] = Array.from({ length: 9 }, (_, i) => ({
  id: String(i),
  version: "v1",
  name: String(i),
  mimeType: "image/png",
  size: 1,
  sha256: "0".repeat(64),
}));
test("large private players limit simultaneous authorization requests", async () => {
  let active = 0,
    maximum = 0;
  const urls = await resolveAssetUrls(
    assets,
    async (a) => {
      maximum = Math.max(maximum, ++active);
      await new Promise<void>((r) => setImmediate(r));
      active--;
      return `url-${a.id}`;
    },
    () => true,
  );
  assert.equal(maximum, 4);
  assert.equal(Object.keys(urls!).length, 9);
});
test("revocation or a newer snapshot discards late asset results and stops queueing", async () => {
  let current = true,
    requested = 0;
  const releases: Array<() => void> = [];
  const pending = resolveAssetUrls(
    assets,
    async (a) => {
      requested++;
      await new Promise<void>((r) => releases.push(r));
      return `url-${a.id}`;
    },
    () => current,
  );
  assert.equal(requested, 4);
  current = false;
  releases.forEach((r) => r());
  assert.equal(await pending, null);
  assert.equal(requested, 4);
});
test("an authorization failure stops additional asset requests", async () => {
  let requested = 0;
  const releases: Array<() => void> = [];
  const pending = resolveAssetUrls(
    assets,
    async (a) => {
      requested++;
      if (a.id === "0") throw new Error("Access revoked");
      await new Promise<void>((r) => releases.push(r));
      return a.id;
    },
    () => true,
  );
  await assert.rejects(pending, /Access revoked/);
  releases.forEach((r) => r());
  await new Promise<void>((r) => setImmediate(r));
  assert.ok(requested <= 4);
});
