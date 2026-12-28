// Hosts use this same list for file pickers, drag and drop and OS "Open With".
export const movieTypes = {
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm",
  mkv: "video/x-matroska", ogv: "video/ogg", avi: "video/x-msvideo", wmv: "video/x-ms-wmv",
  mpg: "video/mpeg", mpeg: "video/mpeg", flv: "video/x-flv", "3gp": "video/3gpp",
};
export const slideTypes = {
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ppsx: "application/vnd.openxmlformats-officedocument.presentationml.slideshow",
  ppt: "application/vnd.ms-powerpoint", pps: "application/vnd.ms-powerpoint",
};
export const mediaExtensions = [...Object.keys(movieTypes), ...Object.keys(slideTypes)];
export const maxSlideBytes = 128 * 1024 * 1024;
export const maxSlides = 250;
export class SlideLimitError extends Error {}
export class SlideReadError extends Error {
  constructor(readonly reason: "missing" | "hidden" | "count" | "render", readonly page?: number) {
    super(reason);
  }

  describe(zh: boolean) {
    switch (this.reason) {
      case "missing": return zh ? `找不到第 ${this.page} 页对应的幻灯片。请在 PowerPoint 中另存为新的 .pptx 后再打开。`
        : `Cannot find slide ${this.page}. Save a new .pptx copy in PowerPoint and open it again.`;
      case "hidden": return zh ? "没有可显示的幻灯片。请在 PowerPoint 中取消隐藏至少一页。"
        : "No visible slides. Unhide at least one slide in PowerPoint.";
      case "count": return zh ? "播放器读取的页数与放映列表不一致。请在 PowerPoint 中另存为新的 .pptx 后再打开。"
        : "The player could not match the slides to the presentation order. Try a new .pptx copy.";
      case "render": return zh ? `播放器无法显示第 ${this.page} 页。请检查这一页中的对象。`
        : `The player could not display slide ${this.page}. Check the objects on that slide.`;
    }
  }
}

export function fileKind(name: string, mime = "") {
  const ext = name.match(/\.([^.]+)$/)?.[1]?.toLowerCase() ?? "";
  if (["promeo", "prv", "zip"].includes(ext)) return "project";
  if (Object.hasOwn(slideTypes, ext)) return ext === "ppt" || ext === "pps" ? "ppt" : "pptx";
  if (Object.hasOwn(movieTypes, ext) || mime.startsWith("video/")) return "video";
  if (mime === slideTypes.pptx || mime === slideTypes.ppsx) return "pptx";
  if (mime === slideTypes.ppt) return "ppt";
  return "project";
}
