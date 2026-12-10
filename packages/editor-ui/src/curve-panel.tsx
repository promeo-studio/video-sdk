import React, { useId, useRef, useState } from "react";
import { keyframeValue } from "@prompthon/promeo-renderer";
import type { Keyframe } from "@prompthon/promeo-contracts";
import { useI18n } from "./i18n.js";

export function CurvePanel({ properties, frames, onChange }: {
  properties: Record<string, Record<string, Keyframe>>;
  frames: number;
  onChange: (name: string, value: Record<string, Keyframe>) => void;
}) {
  const { t } = useI18n();
  const key = useId();
  const ref = useRef<SVGSVGElement>(null);
  const [property, choose] = useState("");
  const [selected, select] = useState("");
  const [draft, setDraft] = useState<Keyframe | null>(null);
  const names = Object.keys(properties);
  const active = names.includes(property) ? property : names[0];
  const points = active ? properties[active]! : {};
  const numeric = Object.values(points).filter(p => typeof p.value === "number");
  if (!active || !numeric.length) return <p className="vs-muted vs-small">{t("Add a numeric keyframe to open its curve.")}</p>;
  const own = points[selected];
  const last = Math.max(1, frames - 1, ...numeric.map(p => p.frame));
  const first = Math.min(0, ...numeric.map(p => p.frame));
  const high = Math.max(...numeric.map(p => Number(p.value))) + 0.5;
  const low = Math.min(...numeric.map(p => Number(p.value))) - 0.5;
  const x = (f: number) => 12 + (f - first) * 216 / (last - first);
  const y = (v: number) => 104 - (v - low) * 92 / (high - low);
  const displayed = draft ? { ...points, [draft.id]: draft } : points;
  const path = Array.from({ length: 81 }, (_, i) => {
    const f = first + (last - first) * i / 80;
    return `${i ? "L" : "M"}${x(f)},${y(Number(keyframeValue(displayed, f, low)))}`;
  }).join(" ");
  const move = (e: React.PointerEvent<SVGCircleElement>, p: Keyframe) => {
    if (!ref.current) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    select(p.id);
    const rect = ref.current.getBoundingClientRect();
    let next = p;
    const update = (event: PointerEvent) => {
      const f = Math.min(last, Math.max(first, Math.round(first + (last - first) * ((event.clientX - rect.x) / rect.width * 240 - 12) / 216)));
      if (numeric.some(other => other.id !== p.id && other.frame === f)) return;
      const v = Math.max(low, Math.min(high, low + (high - low) * (104 - (event.clientY - rect.y) / rect.height * 118) / 92));
      next = { ...p, frame: f, value: Number(v.toFixed(3)) };
      setDraft(next);
    };
    const cleanup = () => {
      el.removeEventListener("pointermove", update); el.removeEventListener("pointerup", commit);
      el.removeEventListener("pointercancel", cleanup); setDraft(null);
    };
    const commit = () => { cleanup(); onChange(active, { ...points, [p.id]: next }); };
    el.addEventListener("pointermove", update);
    el.addEventListener("pointerup", commit, { once: true });
    el.addEventListener("pointercancel", cleanup, { once: true });
  };
  return <div className="vs-curve">
    <label htmlFor={key}>{t("Curve property")}</label>
    <select id={key} value={active} onChange={e => { choose(e.target.value); select(""); }}>
      {names.filter(n => Object.values(properties[n]!).some(p => typeof p.value === "number")).map(n => <option key={n}>{n}</option>)}
    </select>
    <svg ref={ref} viewBox="0 0 240 118" role="img" aria-label={t("Keyframe curve")}>
      {[12, 35, 58, 81, 104].map(h => <line key={h} x1="12" x2="228" y1={h} y2={h} stroke="currentColor" opacity=".18" />)}
      <path d={path} stroke="var(--vs-accent,#df8a56)" fill="none" strokeWidth="2" />
      {numeric.map(p => { const draw = displayed[p.id]!; return <circle key={p.id} cx={x(draw.frame)} cy={y(Number(draw.value))}
        tabIndex={0} aria-label={`${t("Keyframe")} ${draw.frame}`} onFocus={() => select(p.id)}
        onPointerDown={e => move(e, p)} r={selected === p.id ? 5 : 4} fill="currentColor" />; })}
    </svg>
    {own && <div className="vs-two">
      {([0, 1, 2, 3] as const).map(index => <label className="vs-field" key={index}>
        <span>{["x1", "y1", "x2", "y2"][index]}</span>
        <input type="number" step="0.05" min={index % 2 === 0 ? 0 : -10} max={index % 2 === 0 ? 1 : 10}
          value={(own.bezier ?? [0.25, 0.1, 0.25, 1])[index]}
          onChange={e => {
            if (!e.target.value) return;
            const bezier: NonNullable<Keyframe["bezier"]> = [...(own.bezier ?? [0.25, 0.1, 0.25, 1])];
            bezier[index] = Math.max(index % 2 === 0 ? 0 : -10, Math.min(index % 2 === 0 ? 1 : 10, Number(e.target.value)));
            onChange(active, { ...points, [own.id]: { ...own, bezier } });
          }} />
      </label>)}
    </div>}
  </div>;
}
