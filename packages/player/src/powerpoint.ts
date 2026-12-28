import { unzipSync } from "fflate";
import { maxSlideBytes, maxSlides, SlideLimitError, SlideReadError } from "./formats.js";
import { mediaAsset, slideArchive, type ImportedPage } from "./import-document.js";

const MiB = 1024 * 1024;
const invalid = () => new Error("Cannot read these slides. Open an unprotected PowerPoint file.");
function dimensions(w: number, h: number) {
  const ratio = w / h;
  if (!Number.isFinite(ratio) || ratio < 0.1 || ratio > 10 || w <= 0) throw invalid();
  const scale = 1920 / Math.max(w, h);
  return {width: Math.round(w * scale), height: Math.round(h * scale)};
}

function xml(bytes: Uint8Array) {
  if (!bytes) throw invalid();
  const text = new TextDecoder().decode(bytes);
  if (/<!DOCTYPE/i.test(text)) throw invalid();
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw invalid();
  return doc;
}

function childrenNamed(parent: Element, name: string) {
  return Array.from(parent.children).filter(child =>
    child.namespaceURI === parent.namespaceURI && child.localName === name);
}

export function pptxPages(buffer: ArrayBuffer) {
  let count = 0, total = 0;
  const names = new Set<string>();
  const parts = unzipSync(new Uint8Array(buffer), {filter: entry => {
    const {name, originalSize} = entry;
    total += originalSize;
    if (names.has(name) || name.startsWith("/") || name.includes("\\") || name.split("/").includes("..") ||
        ++count > 10000 || total > 384 * MiB || originalSize > 128 * MiB ||
        (entry.compression === 0 && entry.size !== originalSize)) throw invalid();
    names.add(name);
    const wanted = /^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/slide\d+\.xml)$/.test(name);
    if (wanted && originalSize > 12 * MiB) throw invalid();
    return wanted;
  }});
  const root = xml(parts["ppt/presentation.xml"]!).documentElement;
  const size = childrenNamed(root, "sldSz")[0];
  const dims = dimensions(Number(size?.getAttribute("cx")), Number(size?.getAttribute("cy")));
  const rels = xml(parts["ppt/_rels/presentation.xml.rels"]!);
  const targets = new Map(Array.from(rels.getElementsByTagNameNS("*", "Relationship"), item =>
    [item.getAttribute("Id"), item.getAttribute("Target") ?? ""]));
  // Only p:presentation/p:sldIdLst sets playback order. The p14:sectionLst
  // extension repeats numeric slide IDs without slide relationship targets.
  const list = childrenNamed(root, "sldIdLst")[0];
  const ids = list ? childrenNamed(list, "sldId") : [];
  if (!ids.length) throw invalid();
  if (ids.length > maxSlides) throw new SlideLimitError();
  const pages = ids.map((id, index) => {
    const key = id.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id")
      || id.getAttributeNS("http://purl.oclc.org/ooxml/officeDocument/relationships", "id");
    const target = key && targets.get(key);
    if (!target) throw new SlideReadError("missing", index + 1);
    const path = target.startsWith("/") ? target.slice(1) : "ppt/" + target.replace(/^\.\//, "");
    if (!Object.hasOwn(parts, path)) throw new SlideReadError("missing", index + 1);
    const slide = xml(parts[path]!);
    const shapes = Array.from(slide.getElementsByTagNameNS("*", "sp"));
    const heading = shapes.find(el => ["title","ctrTitle"].includes(
      el.getElementsByTagNameNS("*", "ph")[0]?.getAttribute("type") ?? ""));
    const title = (heading ?? shapes.find(el => el.getElementsByTagNameNS("*", "t").length))
      ?.getElementsByTagNameNS("*", "p")[0]?.textContent;
    const visible = !["0","false"].includes(slide.documentElement.getAttribute("show") ?? "");
    return { index, title, visible };
  });
  return {...dims, pages};
}

type Slide = {index: number; title?: string | null; visible: boolean};
export async function openSlides(file: Blob, name: string, kind: "ppt" | "pptx", locale: string,
  signal: AbortSignal, progress: (done: number, total: number) => void) {
  if (!file.size) throw invalid();
  if (file.size > maxSlideBytes) throw new SlideLimitError();
  const buffer = await file.arrayBuffer();
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  async function capture(width: number, height: number, pages: Slide[], draw: (i: number) => Promise<void>) {
    const slides = pages.filter(p => p.visible);
    if (pages.length > maxSlides) throw new SlideLimitError();
    if (!slides.length) throw new SlideReadError("hidden");
    const images: ImportedPage[] = [];
    let size = 0;
    for (const {index, title} of slides) {
      signal.throwIfAborted();
      progress(images.length, slides.length);
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = width + "px";
      canvas.style.height = height + "px";
      try { await draw(index); }
      catch { throw new SlideReadError("render", index + 1); }
      signal.throwIfAborted();
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(value => value ? resolve(value) : reject(invalid()), "image/png"));
      if ((size += blob.size) > 480 * MiB) throw new SlideLimitError();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const asset = await mediaAsset(bytes, "slide-" + (index + 1) + ".png", blob.type);
      const label = title?.replace(/\s+/g," ").trim().slice(0,96) || (locale === "zh" ? "第 " + (index+1) + " 页" : "Slide " + (index+1));
      images.push({title:label, asset, bytes});
    }
    signal.throwIfAborted();
    return slideArchive(name, width, height, images, locale);
  }

  try {
    if (kind === "pptx") {
      const {width, height, pages} = pptxPages(buffer);
      const {PPTXViewer} = await import("pptxviewjs");
      const viewer = new PPTXViewer({autoExposeGlobals:false, autoRenderFirstSlide:false,
        enableThumbnails:false, autoChartRerenderDelayMs:0});
      try {
        await viewer.loadFile(buffer);
        if (viewer.getSlideCount() !== pages.length) throw new SlideReadError("count");
        return await capture(width, height, pages, async i => { await viewer.renderSlide(i, canvas); });
      } finally { viewer.destroy(); }
    }
    const header = new Uint8Array(buffer);
    if (![0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1].every((b,i) => header[i] === b)) throw invalid();
    const {loadPptViewer} = await import("@file-viewer/ppt");
    const runtime = await loadPptViewer({worker:false});
    try {
      const ppt = await runtime.open(buffer);
      try {
        const {width,height} = dimensions(ppt.width,ppt.height);
        const pages = ppt.model.slides.map((slide,index) => ({
          index, visible: !slide.hidden,
          title: slide.shapes.find(s => s.text?.sourceText?.trim())?.text?.sourceText || slide.name,
        }));
        return await capture(width,height,pages,async i => {
          await ppt.renderSlide(i, canvas, {scale: width/ppt.width, pixelRatio:1});
          // Reusing one canvas bounds memory. releaseSlide would clear it before toBlob.
        });
      } finally { await ppt.close(); }
    } finally { await runtime.close(); }
  } finally { canvas.width = canvas.height = 0; }
}
