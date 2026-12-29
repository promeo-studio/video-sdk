"use client";
import React, { useEffect, useId, useRef, useState } from "react";
import type { PanelLayout } from "@prompthon/promeo-contracts";

const sides = ["left", "right", "top", "bottom"] as const;
type Side = (typeof sides)[number];
type Placement = Pick<PanelLayout, "direction" | "videoFirst">;

export function sheetPlacement(side: Side): Placement {
  return {
    direction: side === "top" || side === "bottom" ? "vertical" : "horizontal",
    videoFirst: side === "right" || side === "bottom",
  };
}

// Compare distances in fractions of each axis so even very wide and very
// tall workspaces have four equal drop regions. The directory is outside.
export function sheetTarget(x: number, y: number): Side | null {
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return null;
  if (Math.abs(x - 0.5) > Math.abs(y - 0.5)) return x < 0.5 ? "left" : "right";
  return y < 0.5 ? "top" : "bottom";
}

export function SheetDock({ zh, vertical, videoFirst, onPlace }: {
  zh: boolean;
  vertical: boolean;
  videoFirst: boolean;
  onPlace: (placement: Placement) => void;
}) {
  const id = useId();
  const dock = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<Side | null>(null);
  const current = vertical ? (videoFirst ? "bottom" : "top") : (videoFirst ? "right" : "left");
  const label = zh ? "移动课程面板" : "Move lesson panel";
  const names = zh
    ? { left: "左侧", right: "右侧", top: "上方", bottom: "下方" }
    : { left: "Left", right: "Right", top: "Top", bottom: "Bottom" };

  useEffect(() => {
    if (!open) return;
    dock.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      if (!dock.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const cancel = () => {
    start.current = null;
    setTarget(null);
  };
  const choose = (side: Side, restoreFocus: boolean) => {
    setOpen(false);
    onPlace(sheetPlacement(side));
    if (restoreFocus) handle.current?.focus({ preventScroll: true });
  };
  const hit = (e: React.PointerEvent) => {
    const r = dock.current!.getBoundingClientRect();
    return sheetTarget((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };

  return (
    <div ref={dock} className="pr-dock"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && (start.current || open)) {
          e.preventDefault();
          e.stopPropagation();
          dragged.current = true;
          cancel();
          setOpen(false);
          handle.current?.focus({ preventScroll: true });
        }
        if (!open) return;
        e.stopPropagation();
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          const choices = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("[aria-pressed]"));
          const index = choices.indexOf(e.target as HTMLButtonElement);
          const delta = e.key === "ArrowRight" ? 1 : -1;
          choices[(index + delta + choices.length) % choices.length]?.focus({ preventScroll: true });
        }
      }}
    >
      <button className="pr-grip" type="button" ref={handle} aria-label={label}
        title={zh ? "拖动调整课程面板位置，或点击选择方向" : "Drag to move the lesson panel or click to choose a side"}
        aria-expanded={open} aria-controls={open ? id : undefined} aria-haspopup="dialog"
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          dragged.current = false;
          start.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          e.currentTarget.focus({ preventScroll: true });
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const origin = start.current;
          if (!origin || origin.id !== e.pointerId) return;
          if (!dragged.current && Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < 5) return;
          dragged.current = true;
          setOpen(false);
          setTarget(hit(e));
        }}
        onPointerUp={(e) => {
          if (start.current?.id !== e.pointerId) return;
          const side = dragged.current && hit(e);
          cancel();
          if (dragged.current) e.currentTarget.blur();
          if (side) choose(side, false);
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onClick={(e) => {
          if (e.detail && dragged.current) return;
          setOpen((value) => !value);
        }}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
          {[4, 10, 16].map((y) => <g key={y}><circle cx="7" cy={y} r="1.6"/><circle cx="13" cy={y} r="1.6"/></g>)}
        </svg>
      </button>
      {target && (
        <div className="pr-preview" data-side={target} aria-hidden="true">
          <div><span>{zh ? "放在" + names[target] : "Move to " + names[target].toLowerCase()}</span></div>
        </div>
      )}
      {open && (
        <div className="pr-positions" id={id} role="dialog" aria-label={label}>
          {sides.map((side) => (
            <button key={side} type="button" aria-pressed={side === current} onClick={(e) => choose(side, e.detail === 0)}>
              <i data-side={side} aria-hidden="true" />
              {names[side]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
