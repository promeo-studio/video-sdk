const { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol, session } = require("electron");
const { stat } = require("node:fs/promises");
const { basename, extname, isAbsolute, join } = require("node:path");
const { pathToFileURL } = require("node:url");
const { randomUUID } = require("node:crypto");
const { extensions, maxBytes, maxSlideBytes, movieTypes, slideTypes } = require("./project.json");
const { convertMovie, streamMovie } = require("./movie.cjs");
const { installAccount } = require("./account.cjs");
const { installProgress } = require("./progress.cjs");
const { servePlayer } = require("./agent.cjs");
let clearAgent;

// Intercept this reserved origin inside Electron. Chromium gives it the
// origin isolation required for WebMCP. No listener, DNS or web server.
const scheme = "https";
const origin = "https://promeo-player.invalid";
const home = origin + "/index.html";
const accepts = path => isAbsolute(path) && extensions.includes(extname(path).toLowerCase().slice(1));
let window;
let bindProgressClose;
let ready = false;
let pending = process.argv.slice(1).find(accepts);
let current;
let generation = 0;

// A Finder open event can precede both app readiness and the preload handshake.
function openProject(path) {
  if (!accepts(path)) return;
  generation++;
  pending = path;
  if (app.isReady()) {
    showWindow();
    void deliver();
  }
}

async function deliver() {
  if (!ready || !pending) return;
  const id = generation;
  const path = pending;
  pending = undefined;
  try {
    const info = await stat(path);
    const extension = extname(path).toLowerCase().slice(1);
    const mime = movieTypes[extension];
    const limit = slideTypes[extension] ? maxSlideBytes : maxBytes;
    if (!info.isFile() || !info.size) throw new Error("Please select a non-empty file.");
    if (!mime && info.size > limit) throw new Error("Please choose a file up to " + limit / 1048576 + " MiB.");
    if (id !== generation || !ready) return;
    current?.cancel?.();
    clearAgent?.();
    current = { path, extension, mime, size: info.size, url: origin + "/project/" + randomUUID() };
    window.webContents.send("show-project", current.url, basename(path), info.size);
    window.setRepresentedFilename(path);
    app.addRecentDocument(path);
  } catch (error) {
    if (id === generation && ready) dialog.showErrorBox("Cannot open file", error.message);
  }
}

async function chooseProject() {
  showWindow();
  const result = await dialog.showOpenDialog(window, {
    properties: ["openFile"], filters: [{ name: "Promeo, video & PowerPoint", extensions }],
  });
  if (!result.canceled && result.filePaths.length) openProject(result.filePaths[0]);
}

function showWindow() {
  if (window) {
    if (window.isMinimized()) window.restore();
    window.show();
    return;
  }
  window = new BrowserWindow({
    title: "Promeo Player", width: 1120, height: 770, minWidth: 540, minHeight: 380,
    titleBarStyle: "hiddenInset", trafficLightPosition: { x: 20, y: 23 },
    backgroundColor: "#101214", show: false, autoHideMenuBar: true,
    webPreferences: {
      enableBlinkFeatures: "WebMCP",
      preload: join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false,
    },
  });
  bindProgressClose?.(window);
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", e => e.preventDefault());
  window.once("ready-to-show", () => window?.show());
  window.on("closed", () => {
    clearAgent?.();
    generation++;
    ready = false;
    current?.cancel?.();
    current = undefined;
    window = undefined;
  });
  void window.loadURL(home);
}

function fromViewer(event) {
  return window && event.sender === window.webContents &&
    event.senderFrame === window.webContents.mainFrame && event.senderFrame.url === home;
}

function start() {
  app.on("open-file", (event, path) => {
    event.preventDefault();
    openProject(path);
  });
  app.on("second-instance", (_event, argv) => {
    const path = argv.slice(1).find(accepts);
    if (path) openProject(path);
    else if (app.isReady()) showWindow();
  });
  app.whenReady().then(() => {
    if (process.platform === "darwin") clearAgent = servePlayer(app, ipcMain, fromViewer);
    installAccount({ BrowserWindow, ipcMain, session }, fromViewer, () => window);
    bindProgressClose = installProgress(app, ipcMain, fromViewer);
    nativeTheme.themeSource = "dark";
    // Serve only the packaged viewer and one host-selected project. The renderer
    // cannot send a filesystem path or request another file via this protocol.
    protocol.handle(scheme, request => {
      const url = new URL(request.url);
      if (request.method !== "GET" || url.origin !== origin) return new Response(null, { status: 403 });
      // Media fragments (#t=...) describe a time window in the same file.
      url.hash = "";
      if (url.href === current?.url) return current.mime
        ? streamMovie(request, current) : net.fetch(pathToFileURL(current.path).href);
      if (request.url === home) {
        // The viewer and all its assets are local to this application.
        return net.fetch(pathToFileURL(join(__dirname, "index.html")).href).then(page =>
          new Response(page.body, {headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Origin-Agent-Cluster": "?1",
            "Permissions-Policy": "document-domain=(), tools=(self)",
          }}));
      }
      if (/^\/assets\/[\w.-]+\.(js|svg)$/.test(url.pathname))
        return net.fetch(pathToFileURL(join(__dirname, url.pathname)).href);
      return new Response(null, { status: 404 });
    });
    session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
      callback((permission === "fullscreen" || permission === "clipboard-sanitized-write") &&
        contents === window?.webContents && contents.getURL() === home);
    });
    ipcMain.on("choose-project", event => { if (fromViewer(event)) void chooseProject(); });
    ipcMain.handle("convert-movie", async (event, url) => {
      const source = current;
      if (!fromViewer(event) || !source?.mime || source.url !== url || source.cancel)
        throw new Error("No movie selected.");
      const movie = await convertMovie(source, app.getPath("temp"));
      if (current !== source) throw new Error("Selection changed.");
      const name = basename(source.path, extname(source.path)) + ".mp4";
      current = { ...movie, cancel: source.cancel, url: origin + "/project/" + randomUUID() };
      return { name, size: movie.size, url: current.url };
    });
    ipcMain.on("dropped-project", (event, path) => {
      if (fromViewer(event) && typeof path === "string") openProject(path);
    });
    ipcMain.on("viewer-ready", event => {
      if (fromViewer(event)) {
        ready = true;
        void deliver();
      }
    });
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: "appMenu" },
      { label: "File", submenu: [
        { label: "Open…", accelerator: "CmdOrCtrl+O", click: chooseProject },
        { role: "recentDocuments", submenu: [{ role: "clearRecentDocuments" }] },
        { type: "separator" }, { role: "close" },
      ] },
      { role: "editMenu" },
      { label: "View", submenu: [{ role: "togglefullscreen" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }] },
      { role: "windowMenu" },
    ]));
    app.on("activate", showWindow);
    showWindow();
  });
}

if (app.requestSingleInstanceLock()) start();
else app.quit();
