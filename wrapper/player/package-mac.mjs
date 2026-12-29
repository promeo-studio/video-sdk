import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { packager } from "@electron/packager";
import { VIDEO_ARCHIVE_LIMIT } from "@prompthon/promeo-encoder";
import { mediaExtensions, movieTypes, slideTypes, maxSlideBytes } from "@prompthon/promeo-player/formats";
import { playerToolDefinitions } from "@prompthon/promeo-player/webmcp";

if (process.platform !== "darwin") throw new Error("Build on macOS to sign the local app.");
const root = import.meta.dirname;
const out = join(root, "dist");
const dir = join(out, "source");
const metadata = JSON.parse(await readFile(join(root, "../file-type.json"), "utf8"));
const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const name = "Promeo Player";
const icon = join(root, "..", metadata.macOS.applicationIcon);
const documentIcon = join(root, "..", metadata.macOS.icon);
if (basename(documentIcon) === basename(icon)) throw new Error("Project files need their own icon.");
const types = metadata.extensions.map(ext => ext.slice(1));
const uti = metadata.macOS.typeIdentifier;
const runtime = { name: "promeo-player", productName: name, version, main: "main.cjs" };
for (const file of ["main.cjs", "preload.cjs", "movie.cjs", "agent.cjs", "account.cjs", "progress.cjs", "progress-worker.cjs"]) await copyFile(join(root, file), join(dir, file));
const progressDir = join(dir, "progress");
await mkdir(progressDir, { recursive: true });
await writeFile(join(progressDir, "package.json"), JSON.stringify({ type: "module" }));
for (const file of ["progress.js", "progress-sqlite.js"]) {
  await copyFile(join(root, "../../packages/player/dist", file), join(progressDir, file));
}
const toolManifest = join(out, "player-tools.json");
await writeFile(toolManifest, JSON.stringify({version, tools:playerToolDefinitions}));
await writeFile(join(dir, "package.json"), JSON.stringify(runtime));
await writeFile(join(dir, "project.json"), JSON.stringify({
  extensions: [...types, "zip", ...mediaExtensions], movieTypes, slideTypes, maxSlideBytes, maxBytes: VIDEO_ARCHIVE_LIMIT,
}));

const [output] = await packager({
  name, dir, out, platform: "darwin", arch: process.arch, electronVersion: "45.8.2",
  extraResource: [documentIcon, join(root, "../../packages/player/dist/MediaNotices.txt"),
    join(root, "promeo-mcp.cjs"), toolManifest],
  appBundleId: "app.promeo.player", appVersion: version, icon, asar: true, prune: false, overwrite: true,
  extendInfo: {
    CFBundleIconFile: basename(icon),
    LSApplicationCategoryType: "public.app-category.video",
    CFBundleDocumentTypes: [{
      CFBundleTypeName: metadata.name, CFBundleTypeRole: "Viewer", CFBundleTypeIconFile: basename(documentIcon),
      LSHandlerRank: "Owner", LSItemContentTypes: [uti], CFBundleTypeExtensions: types,
    }, {
      CFBundleTypeName: "Movie", CFBundleTypeRole: "Viewer", LSHandlerRank: "Alternate",
      CFBundleTypeExtensions: Object.keys(movieTypes),
      LSItemContentTypes: ["public.mpeg-4", "com.apple.m4v-video", "com.apple.quicktime-movie",
        "org.webmproject.webm", "org.matroska.mkv", "org.xiph.ogg-video", "public.avi",
        "com.microsoft.windows-media-wmv", "public.mpeg", "com.adobe.flash.video", "public.3gpp"],
    }, {
      CFBundleTypeName: "PowerPoint", CFBundleTypeRole: "Viewer", LSHandlerRank: "Alternate",
      CFBundleTypeExtensions: Object.keys(slideTypes),
      LSItemContentTypes: ["com.microsoft.powerpoint.ppt", "com.microsoft.powerpoint.pps",
        "org.openxmlformats.presentationml.presentation", "org.openxmlformats.presentationml.slideshow"],
    }],
    UTExportedTypeDeclarations: [{
      UTTypeIdentifier: uti, UTTypeDescription: metadata.name, UTTypeIconFile: basename(documentIcon),
      UTTypeConformsTo: metadata.macOS.conformsTo,
      UTTypeTagSpecification: { "public.filename-extension": types, "public.mime-type": metadata.mimeType },
    }],
  },
});
const bundle = join(output, name + ".app");
for (const source of [icon, documentIcon]) {
  const packaged = await readFile(join(bundle, "Contents", "Resources", basename(source)));
  if (!packaged.equals(await readFile(source))) throw new Error("Incorrect bundled icon: " + source);
}
// Local installation only. Distribution needs a Developer ID and notarization.
execFileSync("codesign", ["--force", "--deep", "--sign", "-", bundle], { stdio: "inherit" });
execFileSync("codesign", ["--verify", "--deep", "--strict", bundle], { stdio: "inherit" });
console.log(bundle);
