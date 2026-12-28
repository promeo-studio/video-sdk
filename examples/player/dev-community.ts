import type { Plugin } from "vite";

/** Share localhost cookies with the real Community sign-in page in development. */
export function communityAuth(): Plugin {
  return {
    name: "promeo-community-auth",
    apply: "serve",
    configureServer(server) {
      const port = process.env.PROMEO_LOCAL_ACCOUNT_PORT || "3303";
      if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)
        throw new Error("Invalid local Community port");
      const community = "http://localhost:" + Number(port);
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? "/";
        const path = url.split("?")[0];
        const entry = path === "/" || path === "/index.html";
        const capture = /^\/api\/community\/video-playback\/[\da-f-]{36}\/captures\/[\da-f-]{36}\/(?:state|submissions)$/i.test(path);
        if (!entry && !capture && path !== "/sign-in" && path !== "/api/community/account") return next();
        const host = req.headers.host;
        const localPort = req.socket.localPort;
        if (host === "127.0.0.1:" + localPort && entry) {
          res.writeHead(302, { Location: "http://localhost:" + localPort + url }).end();
          return;
        }
        if (entry) return next();
        res.setHeader("Cache-Control", "private, no-store");
        if (
          host !== "localhost:" + localPort ||
          !["127.0.0.1", "::1"].includes(req.socket.remoteAddress ?? "")
        ) {
          res.writeHead(403).end();
          return;
        }
        if (req.method !== (capture ? "POST" : "GET")) {
          res.writeHead(405).end();
          return;
        }
        if (path === "/sign-in") {
          res.writeHead(302, { Location: community + "/sign-in" }).end();
          return;
        }
        // Only Community can resolve a Clerk session to a registered actor.
        // Never forward unrelated local cookies, client authorization headers or query parameters.
        const cookie = (req.headers.cookie ?? "")
          .split(/;\s*/)
          .filter((part) => /^__(?:session|client_uat|clerk_db_jwt)(?:_[\w-]+)?=/.test(part))
          .join("; ");
        res.setHeader("Content-Type", "application/json");
        try {
          if (capture) {
            if (req.headers.origin !== "http://" + host || req.headers["content-type"]?.split(";")[0] !== "application/json") {
              res.writeHead(403).end();
              return;
            }
            const parts: Buffer[] = [];
            let size=0;
            for await (const chunk of req) {
              size+=chunk.length;
              if(size>12*1024*1024) {
                res.writeHead(413).end();
                return;
              }
              parts.push(chunk);
            }
            const body=Buffer.concat(parts).toString("utf8");
            const request=JSON.parse(body);
            const response=await fetch(community+path,{
              method:"POST",body,redirect:"error",signal:AbortSignal.timeout(10000),
              headers:{"Content-Type":"application/json",...(request.mode==="Identified" || request.teamAccess===true?{Cookie:cookie}:{})},
            });
            res.writeHead(response.status).end(await response.text());
            return;
          }
          const response = await fetch(community + "/api/community/account", {
            headers: { Accept: "application/json", Cookie: cookie },
            redirect: "error",
            signal: AbortSignal.timeout(10000),
          });
          if (response.status === 401 || response.status === 403) {
            res.writeHead(response.status).end('{"error":"account_required"}');
            return;
          }
          if (!response.ok) throw new Error("Account service unavailable");
          const { actorId } = await response.json();
          if (typeof actorId !== "string" || !actorId.trim()) throw new Error("Invalid account");
          res.end(JSON.stringify({ actorId }));
        } catch {
          res.writeHead(503).end('{"error":"account_unavailable"}');
        }
      });
    },
  };
}
