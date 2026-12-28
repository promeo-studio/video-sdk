// Auth lives in a separate, in-memory browser session. The local viewer keeps
// its own HTTPS protocol handler and never receives cookies or remote HTML.
const community = "https://prompthon.io";

function accountOrigin(localPort) {
  if (!localPort) return community;
  if (!/^\d{1,5}$/.test(localPort) || Number(localPort) < 1 || Number(localPort) > 65535)
    throw new Error("Invalid local account port.");
  return "http://localhost:" + Number(localPort);
}

async function readActor(auth, origin) {
  const response = await auth.fetch(origin + "/api/community/account", {
    headers: { Accept: "application/json" },
    credentials: "include", cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error("Account unavailable.");
  const data = await response.json();
  if (typeof data?.actorId !== "string" || !data.actorId.trim()) throw new Error("Invalid account.");
  return data.actorId;
}

function installAccount({ BrowserWindow, ipcMain, session }, fromViewer, owner) {
  const origin = accountOrigin(process.env.PROMEO_LOCAL_ACCOUNT_PORT);
  let auth, popup, checking;
  ipcMain.handle("scene-login", async event => {
    if (!fromViewer(event)) throw new Error("Unknown viewer.");
    if (popup) {
      popup.focus();
      return;
    }
    if (!auth) {
      auth = session.fromPartition("promeo-sign-in");
      auth.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
      auth.on("will-download", event => event.preventDefault());
    }
    const login = new BrowserWindow({
      parent: owner(), width: 520, height: 720, title: "Promeo · Sign in", autoHideMenuBar: true,
      webPreferences: { session: auth, sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    popup = login;
    login.once("closed", () => { popup = undefined; });
    login.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    try {
      await login.loadURL(origin + "/sign-in");
    } catch {
      if (!login.isDestroyed()) login.close();
      throw new Error("Could not load sign-in.");
    }
  });
  ipcMain.handle("scene-capture", async (event, projectId, releaseId, request) => {
    if (!fromViewer(event)) throw new Error("Unknown viewer.");
    if (![projectId,releaseId].every(value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value)))
      throw new Error("Invalid release.");
    const identified = request?.mode === "Identified";
    if (!identified && request?.mode !== "Anonymous") throw new Error("Invalid submission.");
    if (identified && (!auth || await readActor(auth, origin) !== request.expectedActor))
      throw new Error("capture_401");
    const team = request.teamAccess === true && auth;
    const channel = identified || team ? auth : session.fromPartition("promeo-anonymous");
    const action = request.state === true ? "state" : "submissions";
    const response = await channel.fetch(origin + "/api/community/video-playback/" + projectId +
      "/captures/" + releaseId + "/" + action, {
      method: "POST", headers: {"Content-Type":"application/json"}, body:JSON.stringify(request),
      credentials: identified || team ? "include" : "omit", cache:"no-store", redirect:"error",
      signal:AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error("capture_" + response.status);
    return response.json();
  });
  ipcMain.handle("scene-actor", async event => {
    if (!fromViewer(event)) throw new Error("Unknown viewer.");
    // Opening a local project never contacts a remote service before Sign in.
    if (!auth) return null;
    checking ??= readActor(auth, origin).finally(() => { checking = undefined; });
    const id = await checking;
    if (id && popup) popup.close();
    return id;
  });
}

module.exports = { installAccount, readActor, accountOrigin };
