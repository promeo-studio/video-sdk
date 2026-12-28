import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { accountOrigin, readActor, installAccount } = createRequire(import.meta.url)(
  "../wrapper/player/account.cjs",
);

test("desktop scene auth uses the configured service, never a URL supplied by a file", async () => {
  assert.equal(accountOrigin(), "https://prompthon.io");
  const origin = accountOrigin("3303");
  assert.equal(origin, "http://localhost:3303");
  for (const port of ["0", "65536", "https://other.invalid", "80/path"])
    assert.throws(() => accountOrigin(port));
  const auth = {
    fetch: async (url: string, options: RequestInit) => {
      assert.equal(url, origin + "/api/community/account");
      assert.equal(options.redirect, "error");
      assert.equal(options.credentials, "include");
      return Response.json({ actorId: "viewer", other: "private" });
    },
  };
  assert.equal(await readActor(auth, origin), "viewer");
  for (const status of [401, 403])
    assert.equal(await readActor({ fetch: () => new Response(null, { status }) }, origin), null);
  await assert.rejects(readActor({ fetch: () => Response.json({ actorId: " " }) }, origin));
  await assert.rejects(readActor({ fetch: () => new Response(null, { status: 500 }) }, origin));
});

test("opening an offline file does not initiate desktop sign-in or accept IPC from an unrelated window", async () => {
  const handlers = new Map<string, (event: object) => Promise<unknown>>();
  const viewer = {};
  installAccount(
    { ipcMain: { handle: handlers.set.bind(handlers) } },
    (e: object) => e === viewer,
    () => viewer,
  );
  assert.equal(await handlers.get("scene-actor")!(viewer), null);
  await assert.rejects(handlers.get("scene-login")!({}), /Unknown viewer/);
  await assert.rejects(handlers.get("scene-actor")!({}), /Unknown viewer/);
});
