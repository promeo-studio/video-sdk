import { id, type Cue } from "@prompthon/promeo-contracts";
const time = (value: string) => {
  const t = value.trim().replace(",", ".").split(":").map(Number);
  return t.reduce((sum, n) => sum * 60 + n, 0);
};
export function parseSrt(srt: string, fps: number): Record<string, Cue> {
  const cues: Record<string, Cue> = {};
  for (const block of srt
    .replace(/^\uFEFF/, "")
    .replace(/\r/g, "")
    .trim()
    .split(/\n\s*\n/)) {
    const lines = block.split("\n"),
      index = lines.findIndex((l) => l.includes("-->"));
    if (index < 0) continue;
    const [start, end] = lines[index]!.split("-->"),
      text = lines
        .slice(index + 1)
        .join("\n")
        .replace(/<[^>]*>/g, "");
    if (!start || !end || !text) continue;
    const startFrame = Math.max(0, Math.round(time(start) * fps)),
      endFrame = Math.round(time(end.trim().split(" ")[0]!) * fps);
    if (
      !Number.isFinite(startFrame) ||
      !Number.isFinite(endFrame) ||
      endFrame <= startFrame
    )
      throw new Error("字幕时间无效");
    const key = id();
    cues[key] = { id: key, startFrame, endFrame, text };
  }
  if (!Object.keys(cues).length) throw new Error("没有找到有效字幕");
  return cues;
}
export function scriptCues(script: string, fps: number, duration: number) {
  const lines = script
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean),
    total = lines.reduce((n, s) => n + s.length, 0);
  let f = 0;
  return Object.fromEntries(
    lines.map((text, i) => {
      const startFrame = f;
      f =
        i === lines.length - 1
          ? duration
          : Math.min(
              duration,
              Math.max(f + 1, Math.round(f + (duration * text.length) / total)),
            );
      const key = id();
      return [key, { id: key, startFrame, endFrame: f, text }];
    }),
  );
}

export function serializeSrt(cues: Cue[], fps: number) {
  const time = (frame: number) => {
    const ms = Math.max(0, Math.round(frame * 1000 / fps));
    const two = (value: number) => String(value).padStart(2, "0");
    return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, "0")}`;
  };
  const ordered = [...cues].sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame);
  return ordered.map((c, index) => `${index + 1}\n${time(c.startFrame)} --> ${time(c.endFrame)}\n${c.text.trim()}`).join("\n\n") + "\n";
}
