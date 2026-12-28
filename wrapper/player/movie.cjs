const { execFile } = require("node:child_process");
const { createReadStream, existsSync, mkdtempSync, rmdirSync, unlinkSync } = require("node:fs");
const { stat } = require("node:fs/promises");
const { join } = require("node:path");
const { Readable } = require("node:stream");
const { promisify } = require("node:util");

// Chromium seeks through byte ranges. Do not copy a whole movie into the renderer.
function streamMovie(request, { path, size, mime }) {
  const range = request.headers.get("range");
  let start = 0, end = size - 1;
  const headers = { "Accept-Ranges": "bytes", "Content-Type": mime, "Cache-Control": "no-store" };
  if (range !== null) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match?.[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else if (match?.[2]) start = Math.max(0, size - Number(match[2]));
    else start = size;
    if (start > end) return new Response(null, {status: 416, headers: {"Content-Range": "bytes */" + size}});
    headers["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
  }
  headers["Content-Length"] = String(end - start + 1);
  const stream = createReadStream(path, { start, end, signal: request.signal });
  return new Response(Readable.toWeb(stream), {status: range === null ? 200 : 206, headers});
}

// The SDK requests a conversion only after the native decoder fails. Force a
// movie demuxer so a renamed playlist cannot request other local or remote files.
const formats = {
  mp4: "mov", mov: "mov", m4v: "mov", "3gp": "mov", avi: "avi", mkv: "matroska", webm: "matroska",
  ogv: "ogg", wmv: "asf", mpg: "mpeg", mpeg: "mpeg", flv: "flv",
};
async function convertMovie(source, temp) {
  const binary = ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"].find(existsSync);
  const format = formats[source.extension];
  if (!binary || !format) throw new Error("No local movie converter available.");
  const dir = mkdtempSync(join(temp, "promeo-movie-"));
  const path = join(dir, "preview.mp4");
  const controller = new AbortController();
  source.cancel = () => {
    controller.abort();
    try { unlinkSync(path); } catch { /* no output */ }
    try { rmdirSync(dir); } catch { /* already removed */ }
  };
  try {
    await promisify(execFile)(binary, [
      "-nostdin", "-loglevel", "error", "-xerror", "-protocol_whitelist", "file",
      "-f", format, "-i", source.path, "-map", "0:v:0", "-map", "0:a:0?",
      "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
      "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:a", "aac", "-movflags", "+faststart", path,
    ], { signal: controller.signal });
    const { size } = await stat(path);
    if (!size) throw new Error("No converted video.");
    return { path, size, mime: "video/mp4" };
  } catch {
    source.cancel();
    throw new Error("Cannot convert this movie locally.");
  }
}

module.exports = { streamMovie, convertMovie };
