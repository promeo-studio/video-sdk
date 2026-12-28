import test from "node:test";
import assert from "node:assert/strict";
import { communityAuth } from "../examples/player/dev-community.js";

// Exercise the Vite middleware without opening a server or creating an identity.
function preview() {
  let handle: (req: object, res: object) => Promise<void>;
  const plugin = communityAuth();
  assert.equal(plugin.apply, "serve");
  assert.equal(typeof plugin.configureServer, "function");
  (plugin.configureServer as Function)({
    middlewares: {
      use(handler: typeof handle) {
        handle = handler;
      },
    },
  });
  return async (url: string, method = "GET", host = "localhost:5186") => {
    const request = {
      url,
      method,
      socket: { localPort: 5186, remoteAddress: "127.0.0.1" },
      headers: {
        host,
        authorization: "Bearer unrelated",
        cookie: "unrelated=value; __session=sample; __client_uat_abc=1; community_test_viewer=ignored",
      },
    };
    const result = { status: 200, location: "", body: "" };
    await handle(request, {
      setHeader() {},
      writeHead(status: number, headers?: { Location: string }) {
        result.status = status;
        result.location = headers?.Location ?? "";
        return this;
      },
      end(body = "") {
        result.body = body;
      },
    });
    return result;
  };
}

test("the local preview uses the Community sign-in page and never accepts a login code", async () => {
  const serve = preview();
  const port = Number(process.env.PROMEO_LOCAL_ACCOUNT_PORT ?? 3303);
  assert.equal(
    (await serve("/?scenes=1", "GET", "127.0.0.1:5186")).location,
    "http://localhost:5186/?scenes=1",
  );
  assert.equal(
    (await serve("/sign-in?redirect_url=/ignored")).location,
    "http://localhost:" + port + "/sign-in",
  );
  assert.equal((await serve("/sign-in", "POST")).status, 405);
  assert.equal((await serve("/api/community/account", "GET", "other.invalid")).status, 403);
});

test("only a verified Community response unlocks the preview and only the actor ID is returned", async (t) => {
  const serve = preview();
  let response = Response.json({ actorId: "registered", privateField: "hidden" });
  const request = t.mock.method(globalThis, "fetch", async () => response);
  const result = await serve("/api/community/account?actorId=ignored");
  assert.deepEqual(JSON.parse(result.body), { actorId: "registered" });
  const [url, options] = request.mock.calls[0]!.arguments;
  assert.equal(
    url,
    "http://localhost:" + Number(process.env.PROMEO_LOCAL_ACCOUNT_PORT ?? 3303) + "/api/community/account",
  );
  assert.deepEqual(options.headers, {
    Accept: "application/json",
    Cookie: "__session=sample; __client_uat_abc=1",
  });
  assert.equal(options.redirect, "error");
  for (const status of [401, 403, 503]) {
    response = new Response(null, { status });
    assert.equal((await serve("/api/community/account")).status, status);
  }
  response = Response.json({ actorId: "" });
  assert.equal((await serve("/api/community/account")).status, 503);
});
