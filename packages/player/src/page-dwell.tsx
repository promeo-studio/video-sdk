"use client";
import React, { useEffect, useId, useRef, useState } from "react";
import { PlayerIcon } from "./player-icons.js";

const options = [Infinity, 0, 1, 2, 3, 5, 10, 15];

export function PageDwell({ seconds, waiting, chinese, onChange }: {
  seconds: number; waiting: boolean; chinese: boolean; onChange: (value: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const title = chinese ? "每页停留" : "Page hold";
  const label = (value: number) => value === Infinity ? "∞" : value + (chinese ? " 秒" : "s");
  const description = (value: number) => value === Infinity ? (chinese ? "手动继续" : "Manual advance")
    : value === 0 ? (chinese ? "不停留" : "No hold") : "";
  const name = [title, label(seconds), description(seconds)].filter(Boolean).join(" · ");
  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      if (!button.current?.contains(e.target as Node) && !panel.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return <div className="promeo-dwell" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button ref={button} type="button" title={name} aria-label={name} aria-haspopup="dialog"
      aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
      <PlayerIcon name="clock" size={16} />
      <span>{label(seconds)}</span>
      <PlayerIcon name="down" size={14} />
      {waiting && <i key={seconds} aria-hidden="true" style={{animationDuration: seconds + "s"}} />}
    </button>
    {open && <div className="promeo-dwell-panel" role="dialog" aria-label={title} id={id} ref={panel}
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.preventDefault();
          close();
          return;
        }
        const items = Array.from(event.currentTarget.querySelectorAll("button"));
        const index = items.indexOf(event.target as HTMLButtonElement);
        if (index < 0) return;
        let next: number;
        if (event.key === "ArrowRight") next = index + 1;
        else if (event.key === "ArrowLeft") next = index - 1;
        else if (event.key === "ArrowDown") next = index + (index < 2 ? 1 : 3);
        else if (event.key === "ArrowUp") next = index < 2 ? index - 1 : Math.max(1, index - 3);
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = items.length - 1;
        else return;
        event.preventDefault();
        items[next]?.focus();
      }}>
      <strong>{title}</strong>
      {options.map(value => <button type="button" key={value} aria-pressed={seconds === value}
        onClick={() => { onChange(value); close(); }}>
        <span>{label(value)}</span>
        {description(value) && <>{description(value)}{seconds === value && <PlayerIcon name="check" size={16} />}</>}
      </button>)}
    </div>}
  </div>;
}
