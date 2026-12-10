import React, { useEffect, useRef, useState } from "react";
import type { AssetRef } from "@prompthon/promeo-contracts";
import { useI18n } from "./i18n.js";
type Preview = { image?: string; wave?: number[] };
const previews = new Map<string, Preview>(),
  listeners = new Set<() => void>();
export function clearPreviewCache() {
  previews.clear();
  for (const listener of listeners) listener();
}
async function videoThumb(url: string, time: number, signal: AbortSignal) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.crossOrigin = new URL(url, location.href).origin === location.origin ? "use-credentials" : "anonymous";
  const wait = (name: string) => new Promise<void>((resolve, reject) => {
    const stop = () => { video.removeEventListener(name, done); video.removeEventListener("error", fail); signal.removeEventListener("abort", fail); clearTimeout(timer); };
    const done = () => { stop(); resolve(); };
    const fail = () => { stop(); reject(new Error("Preview unavailable")); };
    const timer = setTimeout(fail, 4000);
    video.addEventListener(name, done, { once: true });
    video.addEventListener("error", fail, { once: true });
    signal.addEventListener("abort", fail, { once: true });
  });
  try {
    const metadata = wait("loadedmetadata");
    video.src = url;
    await metadata;
    if (!video.videoWidth || !video.videoHeight) throw new Error("Preview unavailable");
    const ready = wait("seeked");
    video.currentTime = Math.max(0.001, Math.min(time, Math.max(0.001, video.duration - 0.01)));
    await ready;
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = Math.max(1, Math.round(240 * video.videoHeight / video.videoWidth));
    canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.7);
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}
export function AssetPreview({
  asset,
  url,
  scope,
  resolve,
  fallback,
  time = 0.1,
}: {
  asset: AssetRef;
  url?: string;
  scope: string;
  resolve: () => Promise<string>;
  fallback: React.ReactNode;
  time?: number;
}) {
  const { t } = useI18n(),
    key = `${scope}:${asset.id}@${asset.version}:${asset.sha256}:${Math.floor(time)}`,
    container = useRef<HTMLDivElement>(null),
    resolver = useRef(resolve),
    [visible, setVisible] = useState(false),
    [epoch, setEpoch] = useState(0),
    [preview, setPreview] = useState<Preview>(() => previews.get(key) ?? {});
  resolver.current = resolve;
  useEffect(() => {
    const clear = () => {
      setPreview({});
      setEpoch((n) => n + 1);
    };
    listeners.add(clear);
    return () => {
      listeners.delete(clear);
    };
  }, []);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" },
    );
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (
      !visible ||
      !/^(image|audio|video)\//.test(asset.mimeType)
    )
      return;
    const cached = previews.get(key);
    if (cached) {
      setPreview(cached);
      return;
    }
    let active = true;
    const controller = new AbortController();
    let context: AudioContext | undefined;
    void (async () => {
      if (asset.mimeType.startsWith("audio/") && asset.size > 64 * 1024 * 1024)
        return;
      const source = url ?? await resolver.current();
      if (asset.mimeType.startsWith("video/")) {
        const image = await videoThumb(source, time, controller.signal);
        if (active) { if (previews.size >= 128) previews.delete(previews.keys().next().value!); previews.set(key, { image }); setPreview({ image }); }
        return;
      }
      const response = await fetch(source, {
          credentials:
            new URL(source, location.href).origin === location.origin
              ? "include"
              : "omit",
          signal: controller.signal,
        });
      if (!response.ok) throw new Error("Preview unavailable");
      const blob = await response.blob();
      let next: Preview;
      if (asset.mimeType.startsWith("image/")) {
        const image = await createImageBitmap(blob),
          canvas = document.createElement("canvas");
        canvas.width = 240;
        canvas.height = 150;
        const ctx = canvas.getContext("2d")!;
        const scale = Math.min(240 / image.width, 150 / image.height);
        ctx.drawImage(
          image,
          (240 - image.width * scale) / 2,
          (150 - image.height * scale) / 2,
          image.width * scale,
          image.height * scale,
        );
        image.close();
        next = { image: canvas.toDataURL("image/webp", 0.8) };
      } else {
        context = new AudioContext();
        const audio = await context.decodeAudioData(await blob.arrayBuffer()),
          samples = audio.getChannelData(0),
          wave = [];
        for (let bin = 0; bin < 80; bin++) {
          let peak = 0;
          const from = Math.floor((samples.length * bin) / 80),
            to = Math.floor((samples.length * (bin + 1)) / 80),
            step = Math.max(1, Math.floor((to - from) / 400));
          for (let i = from; i < to; i += step)
            peak = Math.max(peak, Math.abs(samples[i]!));
          wave.push(peak);
        }
        const max = Math.max(...wave, 0.001);
        next = { wave: wave.map((v) => v / max) };
      }
      if (active) {
        if (previews.size >= 128)
          previews.delete(previews.keys().next().value!);
        previews.set(key, next);
        setPreview(next);
      }
    })()
      .catch(() => {})
      .finally(() => {
        void context?.close().catch(() => {});
      });
    return () => {
      active = false;
      controller.abort();
      void context?.close().catch(() => {});
    };
  }, [key, url, visible, epoch, time]);
  return (
    <div ref={container} className="vs-asset-preview">
      {preview.image ? (
        <img src={preview.image} alt="" />
      ) : preview.wave ? (
        <svg viewBox="0 0 240 70" role="img" aria-label={t("Audio waveform")}>
          {preview.wave.map((value, i) => (
            <line
              key={i}
              x1={i * 3 + 1}
              x2={i * 3 + 1}
              y1={35 - value * 29}
              y2={35 + value * 29}
              stroke="currentColor"
              strokeWidth="2"
            />
          ))}
        </svg>
      ) : url && asset.mimeType.startsWith("image/") ? (
        <img src={url} alt="" />
      ) : (
        fallback
      )}
    </div>
  );
}
