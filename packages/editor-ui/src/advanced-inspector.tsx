import React, { useRef, useState } from "react";
import {
  blendModes, clipTransitionKinds, effectKinds, id, loopKinds, maskShapes, studioClip,
  type SegmentData, type StudioClip, type StudioEffect, type StudioGrade, type StudioMask, type TextRun,
} from "@prompthon/promeo-contracts";
import type { MediaOperation } from "@prompthon/promeo-studio-core";
import { useI18n } from "./i18n.js";

export function AdvancedInspector({ data, lock, dirtyProfile, update, patch, effectKey, maskKey, process, reprocess, resetMedia, expand, durationLimit, colors, pickBackdrop }: {
  data: SegmentData;
  lock: boolean;
  dirtyProfile: StudioClip;
  update: (values: Partial<StudioClip>) => void;
  patch: (values: Partial<SegmentData>) => void;
  effectKey: (id: string, amount: number) => void;
  maskKey: (id: string, property: "x" | "y" | "size" | "rotation" | "feather", value: number) => void;
  process?: (operation: MediaOperation) => void;
  reprocess?: () => void;
  resetMedia: () => void;
  expand: () => void;
  durationLimit: number;
  colors: { id: string; name: string }[];
  pickBackdrop: (id: string) => void;
}) {
  const { t } = useI18n();
  const p = dirtyProfile;
  const grade: StudioGrade = p.grade ?? { shadows: "#808080", midtones: "#808080", highlights: "#808080", curve: [0, .25, .5, .75, 1] };
  const [kind, setKind] = useState<StudioEffect["kind"]>("temperature");
  const [shape, setShape] = useState<StudioMask["shape"]>("ellipse");
  const [style, setStyle] = useState<Partial<TextRun>>({ bold: true, color: "#ffffff" });
  const [wordSelection, setWordSelection] = useState<[number, number]>([0, 0]);
  const wording = useRef<HTMLTextAreaElement>(null);
  const picture = ["video", "image", "shape", "caption", "text", "lottie"].includes(data.type) && !p.transition;
  const effects = p.effects ?? [];
  const masks = p.masks ?? [];
  const setEffect = (ide: string, values: Partial<StudioEffect>) => update({ effects: effects.map(item => item.id === ide ? { ...item, ...values } : item) });
  const setMask = (ide: string, values: Partial<StudioMask>) => update({ masks: masks.map(item => item.id === ide ? { ...item, ...values } : item) });
  const dropKeys = (prefix: string) => Object.fromEntries(Object.entries(data.keyframes).filter(([name]) => !name.startsWith(prefix)));
  const number = (label: string, value: number, min: number, max: number, change: (value: number) => void, step = 1, key?: () => void) =>
    <label className="vs-field vs-compact-field"><span>{t(label)}</span>
      <input type="number" value={value} min={min} max={max} step={step} onChange={e => {
        if (e.target.value !== "") change(Math.min(max, Math.max(min, Number(e.target.value))));
      }} />
      {key && <button type="button" aria-label={t("Add keyframe") + " " + t(label)} title={t("Add keyframe")} onClick={key}>◇</button>}
    </label>;
  const applyRun = () => {
    const [start, end] = wordSelection;
    if (start >= end || !wording.current) return;
    const remaining = (p.runs ?? []).flatMap(run => {
      if (run.end <= start || run.start >= end) return [run];
      return [...(run.start < start ? [{ ...run, end: start }] : []),
        ...(run.end > end ? [{ ...run, start: end }] : [])];
    });
    update({ runs: [...remaining, { start, end, ...style }].sort((a, b) => a.start - b.start) });
  };

  return <fieldset className="vs-advanced" disabled={lock}>
    {p.transition ? <>
      <label className="vs-field"><span>{t("Transition")}</span><select value={p.transition.kind}
        onChange={e => update({ transition: { ...p.transition!, kind: e.target.value as NonNullable<StudioClip["transition"]>["kind"] } })}>
        {clipTransitionKinds.map(k => <option key={k} value={k}>{t(k)}</option>)}</select></label>
      {number("Duration (frames)", data.durationInFrames, 1, Math.max(1, durationLimit), value => patch({ durationInFrames: value }))}
      <p className="vs-muted vs-small">{t("Available on this cut: {count} frames", { count: durationLimit })}</p>
    </> : <>
      {p.compound && <button type="button" onClick={expand}>{t("Expand compound")}</button>}
      {picture && <details open><summary>{t("Canvas and motion")}</summary>
        <div className="vs-row">
          <button type="button" aria-pressed={!!p.flipX} onClick={() => update({ flipX: p.flipX ? undefined : true })}>{t("Mirror horizontally")}</button>
          <button type="button" aria-pressed={!!p.flipY} onClick={() => update({ flipY: p.flipY ? undefined : true })}>{t("Mirror vertically")}</button>
        </div>
        <label className="vs-field"><span>{t("Blend mode")}</span><select value={p.blend ?? "normal"}
          onChange={e => update({ blend: e.target.value as StudioClip["blend"] })}>
          {blendModes.map(mode => <option value={mode} key={mode}>{t(mode)}</option>)}</select></label>
        <label className="vs-field"><span>{t("Loop animation")}</span><select value={p.loopMotion ?? ""} onChange={e =>
          update({ loopMotion: (e.target.value || undefined) as StudioClip["loopMotion"] })}>
          <option value="">{t("none")}</option>{loopKinds.map(k => <option value={k} key={k}>{t(k)}</option>)}</select></label>
        {data.asset && ["image", "video"].includes(data.type) && <>
          <label className="vs-field"><span>{t("Canvas fill")}</span>
            <select value={p.backdrop?.kind ?? ""} onChange={e => {
              const value = e.target.value;
              if (value === "image") {
                if (colors[0]) pickBackdrop(colors[0].id);
              } else update({ backdrop: value === "blur" ? { kind: "blur" } : value === "color" ?
                { kind: "color", color: "#18243a" } : undefined });
            }}>
              <option value="">{t("none")}</option><option value="color">{t("Color")}</option>
              <option value="blur">{t("Blur")}</option><option value="image" disabled={!colors.length}>{t("image")}</option>
            </select>
          </label>
          {p.backdrop?.kind === "color" && <input aria-label={t("Color")} type="color" value={p.backdrop.color}
            onChange={e => update({ backdrop: { kind: "color", color: e.target.value } })} />}
          {p.backdrop?.kind === "image" && <select aria-label={t("Backdrop image")} value={data.rendererAssets?.backdrop?.id}
            onChange={e => pickBackdrop(e.target.value)}>{colors.map(color => <option value={color.id} key={color.id}>{color.name}</option>)}</select>}
        </>}
      </details>}
      {p.adjustment && <details open><summary>{t("Adjustment layer")}</summary>
        {number("Strength", p.adjustment.strength, 0, 1, value => update({ adjustment: { ...p.adjustment!, strength: value } }), 0.05)}
        {number("Fade (frames)", p.adjustment.fade, 0, data.durationInFrames, value => update({ adjustment: { ...p.adjustment!, fade: value } }))}
      </details>}
      {(picture || p.adjustment) && <details open><summary>{t("Effect chain")}</summary>
        <div className="vs-row"><select aria-label={t("Add effect")} value={kind} onChange={e => setKind(e.target.value as typeof kind)}>
          {effectKinds.map(k => <option key={k} value={k}>{t(k)}</option>)}</select>
          <button type="button" onClick={() => update({ effects: [...effects, { id: id(), kind, amount: 25, enabled: true }] })} disabled={effects.length >= 32}>{t("Add effect")}</button></div>
        {effects.map((e, index) => <div className="vs-effect-card" key={e.id}>
          <div className="vs-row"><strong>{t(e.kind)}</strong><span className="vs-spacer" />
            <button type="button" aria-pressed={e.enabled} onClick={() => setEffect(e.id, { enabled: !e.enabled })}>{t("Enabled")}</button>
            <button type="button" title={t("Move up")} disabled={index === 0} onClick={() => {
              const next = [...effects]; [next[index - 1], next[index]] = [next[index]!, next[index - 1]!]; update({ effects: next });
            }}>↑</button>
            <button type="button" aria-label={t("Remove effect")} onClick={() => patch({
              ...data, ...setProfileForPatch(data, { effects: effects.filter(item => item.id !== e.id) }),
              keyframes: dropKeys(`studio.effect.${e.id}`),
            })}>×</button>
          </div>
          {number("Amount", e.amount, -200, 200, value => setEffect(e.id, { amount: value }), 1, () => effectKey(e.id, e.amount))}
        </div>)}
      </details>}
      {(picture || p.adjustment) && <details><summary>{t("Color grade")}</summary>
        <div className="vs-row">
          {(["shadows", "midtones", "highlights"] as const).map(key => <label key={key} className="vs-field">{t(key)}
            <input type="color" value={grade[key]} onChange={e => update({ grade: { ...grade, [key]: e.target.value } })} />
          </label>)}
        </div>
        <div className="vs-curve">
          <svg viewBox="0 0 160 95" role="img" aria-label={t("Tone curve")}>
            <path d="M8 87L152 8" stroke="currentColor" opacity=".28" fill="none" />
            <polyline points={grade.curve.map((v, i) => `${8 + 36 * i},${87 - 79 * v}`).join(" ")} fill="none" stroke="var(--vs-accent)" strokeWidth="2" />
          </svg>
        </div>
        {grade.curve.map((v,index) => <React.Fragment key={index}>
          {number(`${t("Tone point")} ${index * 25}%`, v, 0, 1, value => {
            const curve: StudioGrade["curve"] = [...grade.curve];
            curve[index] = value; update({ grade: { ...grade, curve } });
          }, 0.02)}
        </React.Fragment>)}
        {p.grade && <button onClick={() => update({ grade: undefined })}>{t("Reset color grade")}</button>}
      </details>}
      {data.type === "shape" && <details><summary>{t("Vector shape")}</summary>
        <label className="vs-field">{t("Shape")}<select value={p.shape?.kind ?? ""} onChange={e => update({
          shape: e.target.value ? { kind: e.target.value as "polygon" | "star", points: 5, inner: .48, angle: 0 } : undefined,
        })}><option value="">{t("Standard")}</option><option value="polygon">{t("Polygon")}</option><option value="star">{t("star")}</option></select></label>
        {p.shape && <>
          {number("Points", p.shape.points, 3, 16, value => update({ shape: { ...p.shape!, points: Math.round(value) } }))}
          {p.shape.kind === "star" && number("Inner radius", p.shape.inner, .1, 1, value => update({ shape: { ...p.shape!, inner: value } }), .05)}
          {number("Angle", p.shape.angle, -360, 360, value => update({ shape: { ...p.shape!, angle: value } }))}
          <label className="vs-row">{t("Gradient")}<input type="color" value={p.shape.secondColor ?? "#ed9b50"}
            onChange={e => update({ shape: { ...p.shape!, secondColor: e.target.value } })} /></label>
          {p.shape.secondColor && <button onClick={() => {
            const { secondColor, ...shape } = p.shape!;
            update({ shape });
          }}>{t("Solid fill")}</button>}
        </>}
      </details>}
      {picture && <details><summary>{t("Mask stack")}</summary>
        <div className="vs-row"><select aria-label={t("Mask shape")} value={shape} onChange={e => setShape(e.target.value as typeof shape)}>
          {maskShapes.map(k => <option key={k} value={k}>{t(k)}</option>)}</select>
          <button type="button" onClick={() => update({ masks: [...masks, { id: id(), shape, x: 50, y: 50, size: 100, rotation: 0, feather: 0, invert: false }] })}
            disabled={masks.length >= 12}>{t("Add mask")}</button></div>
        {masks.map(m => <div className="vs-effect-card" key={m.id}>
          <div className="vs-row"><strong>{t(m.shape)}</strong><span className="vs-spacer" />
            <button type="button" aria-pressed={m.invert} onClick={() => setMask(m.id, { invert: !m.invert })}>{t("Invert")}</button>
            <button type="button" aria-label={t("Remove mask")} onClick={() => patch({
              ...setProfileForPatch(data, { masks: masks.filter(item => item.id !== m.id) }), keyframes: dropKeys(`studio.mask.${m.id}.`),
            })}>×</button>
          </div>
          <div className="vs-two">
            {(["x", "y", "size", "rotation", "feather"] as const).map(key => {
              const [min, max] = { x: [-100, 200], y: [-100, 200], size: [1, 300], rotation: [-360, 360], feather: [0, 100] }[key] as [number, number];
              return <React.Fragment key={key}>{number(key, m[key], min, max, value => setMask(m.id, { [key]: value }), 1, () => maskKey(m.id, key, m[key]))}</React.Fragment>;
            })}
          </div>
        </div>)}
      </details>}
      {data.type === "text" && <details><summary>{t("Word styles")}</summary>
        <textarea ref={wording} value={data.text} aria-label={t("Select text to style")} rows={3} readOnly
          onSelect={e => setWordSelection([e.currentTarget.selectionStart, e.currentTarget.selectionEnd])} />
        <div className="vs-row">
          <input type="color" aria-label={t("Color")} value={style.color ?? "#ffffff"} onChange={e => setStyle({ ...style, color: e.target.value })} />
          <button type="button" aria-pressed={!!style.bold} onClick={() => setStyle({ ...style, bold: !style.bold })}>B</button>
          <button type="button" aria-pressed={!!style.italic} onClick={() => setStyle({ ...style, italic: !style.italic })}>I</button>
          <button type="button" aria-pressed={!!style.underline} onClick={() => setStyle({ ...style, underline: !style.underline })}>U</button>
          <button type="button" disabled={wordSelection[1] <= wordSelection[0]} onClick={applyRun}>{t("Apply style")}</button>
        </div>
        {number("Text shadow", p.textShadow ?? 0, 0, 50, value => update({ textShadow: value }))}
        {!!p.runs?.length && <button type="button" onClick={() => update({ runs: undefined })}>{t("Clear word styles")}</button>}
      </details>}
      {process && data.asset && <details open><summary>{t("Media processing")}</summary>
        {p.media && <div className="vs-row"><span>{t(p.media.recipe)}</span>{reprocess && <button type="button" onClick={reprocess}>{t("Edit processing")}</button>}<button type="button" onClick={resetMedia}>{t("Restore original")}</button></div>}
        <div className="vs-process-grid">
          {(data.type === "video" || data.type === "audio") && <>
            <button type="button" onClick={() => process("retime")}>{t("Speed curve")}</button>
            <button type="button" onClick={() => process("reverse")}>{t("Reverse")}</button>
            <button type="button" onClick={() => process("captions")}>{t("Generate captions")}</button>
            <button type="button" onClick={() => process("denoise")}>{t("Denoise")}</button>
          </>}
          {data.type === "video" && <button type="button" onClick={() => process("stabilize")}>{t("Stabilize")}</button>}
          {["video", "image"].includes(data.type) && <>
            <button type="button" onClick={() => process("colorkey")}>{t("Chroma key")}</button>
            <button type="button" onClick={() => process("lumakey")}>{t("Luma key")}</button>
            <button type="button" onClick={() => process("cutout")}>{t("Remove background")}</button>
            <button type="button" onClick={() => process("enhance")}>{t("Enhance")}</button>
          </>}
        </div>
      </details>}
    </>}
  </fieldset>;
}

import { updateStudioClip } from "@prompthon/promeo-contracts";
const setProfileForPatch = (data: SegmentData, values: Partial<StudioClip>) => updateStudioClip(data, values);
