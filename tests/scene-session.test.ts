import assert from "node:assert/strict";
import test from "node:test";
import { createSceneSession } from "../packages/player/src/scene-session.js";

test("a session keeps the verified actor visible during refresh and shares concurrent checks", async () => {
  let calls = 0;
  const host = { currentActor: async () => { calls++; return "a"; }, login() {} };
  const session = createSceneSession(host);
  let notices = 0;
  const unsubscribe = session.subscribe(() => notices++);
  assert.equal(session.snapshot().actor, undefined);
  const initial = session.check();
  assert.equal(session.check(), initial);
  assert.equal(await initial, "a");
  assert.equal(calls, 1);
  const verified = session.snapshot();
  const refresh = session.check();
  assert.equal(session.snapshot(), verified);
  assert.equal(await refresh, "a");
  assert.equal(session.snapshot(), verified);
  assert.equal(notices, 1);
  assert.equal(calls, 2);
  assert.equal(createSceneSession(host).snapshot().actor, undefined);
  unsubscribe();
});

test("revocation supersedes slow responses and switching owners starts a new progress tree", async () => {
  let current: Promise<string | null> = Promise.resolve("a");
  const session = createSceneSession({ currentActor: () => current, login() {} });
  await session.check();
  let finish!: (id: string) => void;
  current = new Promise((resolve) => { finish = resolve; });
  const stale = session.check();
  await Promise.resolve();
  session.invalidate();
  current = Promise.resolve(null);
  await session.check();
  finish("a");
  assert.equal(await stale, null);
  assert.deepEqual(session.snapshot(), { actor: null, epoch: 1, unavailable: false });
  current = Promise.resolve("b");
  await session.check();
  assert.equal(session.snapshot().epoch, 1);
  current = Promise.resolve("c");
  await session.check();
  assert.deepEqual(session.snapshot(), { actor: "c", epoch: 2, unavailable: false });
});

test("a service outage hides captures, keeping progress only for the same returning actor", async () => {
  let id = "a";
  const session = createSceneSession({
    async currentActor() {
      if (!id) throw new Error("offline");
      return id;
    },
    login() {},
  });
  await session.check();
  id = "";
  assert.equal(await session.check(), null);
  assert.deepEqual(session.snapshot(), { actor: null, epoch: 0, unavailable: true });
  id = "a";
  await session.check();
  assert.deepEqual(session.snapshot(), { actor: "a", epoch: 0, unavailable: false });
  id = "";
  await session.check();
  id = "b";
  await session.check();
  assert.deepEqual(session.snapshot(), { actor: "b", epoch: 1, unavailable: false });
});
