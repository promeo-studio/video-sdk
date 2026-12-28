const {createServer} = require("node:net");
const {randomUUID} = require("node:crypto");
const {join} = require("node:path");
const {mkdirSync, lstatSync, unlinkSync, existsSync} = require("node:fs");

// Local user only. No TCP port, no dynamic JS, no filesystem operations from tools.
// Each connection carries one bounded tool invocation for the currently loaded viewer.
function servePlayer(app, ipcMain, fromViewer) {
  const dir = join(app.getPath("userData"), "agent");
  const path = join(dir, "player.sock");
  const error = message => ({ok:false,error:message});
  let target;
  const pending = new Map();
  function clear() {
    target = undefined;
    for (const reply of pending.values()) reply(error("The open document changed."));
    pending.clear();
  }
  ipcMain.on("agent-attach", (event, token) => {
    if (!fromViewer(event)) return;
    clear();
    if (token) target = {token, sender:event.sender};
  });
  ipcMain.on("agent-result", (event, token, id, result) => {
    if (fromViewer(event) && token === target?.token) pending.get(id)?.(result);
  });
  const server = createServer(socket => {
    const id = randomUUID();
    socket.setEncoding("utf8");
    socket.setTimeout(10000, () => socket.destroy());
    socket.on("error", () => socket.destroy());
    socket.on("close", () => pending.delete(id));
    function reply(result) {
      pending.delete(id);
      socket.end(JSON.stringify(result) + "\n");
    }
    let data = "";
    function receive(chunk) {
      data += chunk;
      if (data.length > 32768) return socket.destroy();
      if (!data.includes("\n")) return;
      socket.removeListener("data", receive);
      if (!target || target.sender.isDestroyed()) return reply(error("Open a file in Promeo Player first."));
      try {
        const {name, args} = JSON.parse(data);
        if (typeof name !== "string" || !name.startsWith("promeo_")) return reply(error("Unknown tool."));
        pending.set(id,reply);
        target.sender.send("agent-call", target.token, id, name, args);
      } catch { reply(error("Invalid player request.")); }
    }
    socket.on("data", receive);
  });
  server.maxConnections = 12;
  server.on("error", e => console.warn("Local MCP unavailable", e.code));
  try {
    // A private directory also protects the socket before listen callbacks run.
    mkdirSync(dir, {mode:0o700, recursive:true});
    const stat = lstatSync(dir);
    if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o077)) throw new Error("Unsafe agent directory");
    if (Buffer.byteLength(path) > 102) throw new Error("Profile path too long for local MCP");
    if (existsSync(path)) {
      if (!lstatSync(path).isSocket()) throw new Error("Unexpected file at player socket");
      unlinkSync(path); // Left over after a crash. The app holds the profile lock.
    }
    server.listen(path);
  } catch (e) { console.warn("Local MCP unavailable", e.message); }
  app.once("will-quit", () => { clear(); server.close(); });
  return clear;
}

module.exports = {servePlayer};
