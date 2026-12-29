"use client";
import React, {useEffect, useState} from "react";
import {Video} from "remotion";
import type {VideoDocument} from "@prompthon/promeo-contracts";
import type {RendererRegistry} from "@prompthon/promeo-renderer";
import {createArchivePlayback, type PlayableVideoArchive, repackVideoArchive} from "./archive.js";
import {localMovieRenderer, movieDocument, portableMovie} from "./import-document.js";
import {SubtitlePlayer} from "./subtitle-player.js";
import {maxSlides, SlideLimitError, SlideReadError} from "./formats.js";

// For a host that can stream a selected local file, e.g. Electron's private protocol.
// No value in an imported document or slide can supply this URL or a converter.
export interface MovieSource {
  name: string;
  url: string;
  size: number;
  convert?: () => Promise<MovieSource>;
}
type Input = {
  source: Blob | MovieSource;
  kind: "ppt" | "pptx" | "video";
  name: string;
  locale: "zh" | "en";
};
type Ready = {
  playback: PlayableVideoArchive;
  registry?: RendererRegistry;
  save?: (document: VideoDocument) => Promise<Blob>;
};

function probe(url: string, signal: AbortSignal) {
  return new Promise<{width:number; height:number; seconds:number}>((resolve,reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    const timer = setTimeout(fail, 20000);
    function cleanup() {
      clearTimeout(timer);
      signal.removeEventListener("abort", fail);
      video.onerror = video.onloadeddata = null;
      video.removeAttribute("src");
      video.load();
    }
    function fail() { cleanup(); reject(new Error("Unsupported video codec or unreadable movie.")); }
    signal.addEventListener("abort", fail, {once:true});
    video.onerror = fail;
    video.onloadeddata = () => {
      const {videoWidth: width, videoHeight: height, duration: seconds} = video;
      if (!width || !height || !Number.isFinite(seconds) || seconds <= 0 || seconds > 86400) return fail();
      cleanup();
      resolve({width,height,seconds});
    };
    video.src = url;
  });
}

async function movie(input: Input, signal: AbortSignal, status: (value: string) => void): Promise<Ready> {
  const {name, source, locale} = input;
  const file = source instanceof Blob ? source : undefined;
  let url = source instanceof Blob ? URL.createObjectURL(source) : source.url;
  let bytes = source.size;
  let fileName = name;
  const dispose = () => { if (file) URL.revokeObjectURL(url); };
  try {
    const info = await probe(url,signal).catch(async err => {
      signal.throwIfAborted();
      if (source instanceof Blob || !source.convert) throw err;
      status(locale === "zh" ? "正在本机转换视频…" : "Converting video locally…");
      const converted = await source.convert();
      signal.throwIfAborted();
      url = converted.url;
      bytes = converted.size;
      fileName = converted.name;
      return probe(url,signal);
    });
    const scale = Math.min(1, 7680 / Math.max(info.width,info.height));
    const {document, segmentId} = movieDocument(name,Math.max(16,Math.round(info.width*scale)),
      Math.max(16,Math.round(info.height*scale)),info.seconds,locale);
    const registry: RendererRegistry = {
      [localMovieRenderer.id+"@"+localMovieRenderer.version]: ({data, fps}) =>
        <Video src={url} trimBefore={Math.round(data.sourceStartSeconds*fps)}
          style={{width:"100%",height:"100%",objectFit:"contain",display:"block"}} />,
    };
    return {
      playback:{document, assets:new Map(), resolveAsset: () => url, dispose}, registry,
      async save(edited) {
        if (bytes > 550 * 1024 * 1024) throw new Error(locale === "zh" ? "视频超过工程单个素材 550 MiB 的上限。" : "Video exceeds the 550 MiB asset limit.");
        const movieFile = file ?? await fetch(url).then<Blob>(response => {
          if (!response.ok) throw new Error("Cannot read this video.");
          return response.blob();
        });
        return repackVideoArchive(await portableMovie(edited, segmentId, movieFile, fileName, info.seconds));
      },
    };
  } catch (err) { dispose(); throw err; }
}

async function open(input:Input, signal:AbortSignal, status:(value:string)=>void):Promise<Ready> {
  const {kind, source, name, locale} = input;
  if (kind === "video") return movie(input,signal,status);
  if (!(source instanceof Blob)) throw new Error("PowerPoint input requires a local file.");
  const {openSlides} = await import("./powerpoint.js");
  signal.throwIfAborted();
  const result = await openSlides(source, name, kind, locale, signal, (done,total) =>
    status((locale === "zh" ? "正在读取幻灯片 " : "Reading slides ") + (done+1) + " / " + total));
  return {playback:createArchivePlayback(result)};
}

export function MediaPlayer({input, onReady, interactiveStops}:{
  input:Input; onReady:(playback:PlayableVideoArchive)=>void; interactiveStops?:boolean;
}) {
  const [content,setContent] = useState<Ready>();
  const [progress,setProgress] = useState("");
  const [problem,setProblem] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let loaded: Ready | undefined;
    open(input,controller.signal,setProgress).then(result=>{
      if (controller.signal.aborted) { result.playback.dispose(); return; }
      loaded = result;
      setContent(result);
      onReady(result.playback);
    }).catch(error=>{
      if (controller.signal.aborted) return;
      const zh = input.locale === "zh";
      if (input.kind === "video") setProblem(zh ? "视频编码不受支持或文件已损坏。请尝试 H.264 / AAC 的 MP4。" :
        "Unsupported or damaged movie. Try an MP4 with H.264 video and AAC audio.");
      else if (error instanceof SlideLimitError) setProblem(zh
        ? "演示文稿太大。请拆分到每份 " + maxSlides + " 页、128 MiB 以内，或压缩幻灯片中的图片。"
        : "Presentation too large. Use up to " + maxSlides + " slides and 128 MiB per file, or compress the pictures.");
      else if (error instanceof SlideReadError) setProblem(error.describe(zh));
      else setProblem(zh ? "播放器无法读取此演示文稿。请尝试在 PowerPoint 中另存为未加密的 .pptx 文件。"
        : "The player could not read this presentation. Try saving an unprotected .pptx copy in PowerPoint.");
    });
    return () => { controller.abort(); loaded?.playback.dispose(); };
  },[input,onReady]);
  if (problem) return <div role="alert">{problem}</div>;
  if (!content) return <div role="status">{progress || (input.locale === "zh" ? "正在打开…" : "Opening…")}</div>;
  return <SubtitlePlayer playback={content.playback} registry={content.registry} saveSource={content.save}
    interactiveStops={interactiveStops} presentationControls controls />;
}
