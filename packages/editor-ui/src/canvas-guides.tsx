import React, { useState } from "react";
import { studioClip, type SegmentData, type StudioClip } from "@prompthon/promeo-contracts";
import { useI18n } from "./i18n.js";

export function CanvasGuides({ display, data, onCrop, onMask }: {
  display: "crop" | "mask";
  data: SegmentData;
  onCrop: (crop: SegmentData["crop"]) => void;
  onMask: (masks: NonNullable<StudioClip["masks"]>) => void;
}) {
  const { t } = useI18n();
  const [crop, setCrop] = useState<SegmentData["crop"]>();
  const [maskPoint, setMaskPoint] = useState<{ x: number; y: number }>();
  const masks = studioClip(data).masks ?? [];
  const mask = masks.at(-1);
  const current = crop ?? data.crop;
  const gesture = (e: React.PointerEvent<HTMLButtonElement>, move: (dx: number, dy: number) => void, save: () => void, cancel: () => void) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const element = e.currentTarget, parent = element.closest<HTMLElement>(".vs-canvas-guides")!;
    const rect = parent.getBoundingClientRect();
    const degrees = data.rotation * Math.PI / 180;
    const width = parent.offsetWidth, height = parent.offsetHeight;
    const center = { x: e.clientX, y: e.clientY };
    element.setPointerCapture(e.pointerId);
    const handle = (event: PointerEvent) => {
      const dx = event.clientX - center.x, dy = event.clientY - center.y;
      const ratio = rect.width / Math.max(1, Math.abs(width * Math.cos(degrees)) + Math.abs(height * Math.sin(degrees)));
      move(((dx * Math.cos(degrees) + dy * Math.sin(degrees)) / ratio) / width * 100,
        ((-dx * Math.sin(degrees) + dy * Math.cos(degrees)) / ratio) / height * 100);
    };
    const cleanup = () => {
      element.removeEventListener("pointermove", handle); element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", canceled);
    };
    const canceled = () => { cleanup(); cancel(); };
    const up = () => { cleanup(); save(); };
    element.addEventListener("pointermove", handle);
    element.addEventListener("pointerup", up, { once: true });
    element.addEventListener("pointercancel", canceled, { once: true });
  };
  if (display === "mask" && !mask) return null;
  return <div className="vs-canvas-guides">
    {display === "crop" ? <div className="vs-crop-window" style={{
      top: current.top + "%", right: current.right + "%", bottom: current.bottom + "%", left: current.left + "%",
    }}>
      {(["top","right","bottom","left"] as const).map((edge) => <button className={`vs-crop-handle ${edge}`} key={edge}
        title={t("Adjust crop") + " " + t(edge)} aria-label={t("Adjust crop") + " " + t(edge)}
        onPointerDown={e => {
          let next = { ...data.crop };
          const other = { top: "bottom", bottom: "top", left: "right", right: "left" } as const;
          gesture(e, (x, y) => {
            const direction = { top: y, right: -x, bottom: -y, left: x } as const;
            next = { ...data.crop, [edge]: Math.max(0, Math.min(99 - data.crop[other[edge]], Math.round(data.crop[edge] + direction[edge]))) };
            setCrop(next);
          }, () => { setCrop(undefined); onCrop(next); }, () => setCrop(undefined));
        }} />)}
    </div> : <>
      <div className="vs-mask-guide" style={{ left: `${maskPoint?.x ?? mask!.x}%`, top: `${maskPoint?.y ?? mask!.y}%`,
        width: `${mask!.size * .65}%`, height: `${mask!.size * .65}%`, transform: `translate(-50%,-50%) rotate(${mask!.rotation}deg)`,
        borderRadius: mask!.shape === "ellipse" ? "50%" : undefined }} />
      <button className="vs-mask-center" aria-label={t("Move mask")} title={t("Move mask")}
        style={{ left: `${maskPoint?.x ?? mask!.x}%`, top: `${maskPoint?.y ?? mask!.y}%` }}
        onPointerDown={e => {
          let next = { x: mask!.x, y: mask!.y };
          gesture(e, (x,y) => {
            next = { x: Math.max(-100, Math.min(200, Math.round(mask!.x + x))), y: Math.max(-100, Math.min(200, Math.round(mask!.y + y))) };
            setMaskPoint(next);
          }, () => { setMaskPoint(undefined); onMask(masks.map(m => m.id === mask!.id ? { ...m, ...next } : m)); }, () => setMaskPoint(undefined));
        }}>⊕</button>
    </>}
  </div>;
}
