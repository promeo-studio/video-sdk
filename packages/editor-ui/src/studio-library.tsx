import React, { useState } from "react";
import { Bookmark, Plus, Wand2 } from "lucide-react";
import { clipTransitionKinds, id, type StudioEffect, type StudioClip } from "@prompthon/promeo-contracts";
import type { MediaOperation } from "@prompthon/promeo-studio-core";
import { useI18n } from "./i18n.js";

export const looks: ReadonlyArray<{ name: string; family: string; effects: [StudioEffect["kind"], number][] }> = [
  { name: "Clear", family: "Everyday", effects: [["brightness", 8], ["contrast", 12]] },
  { name: "Warm light", family: "Tone", effects: [["temperature", 32], ["saturation", 12]] },
  { name: "Cool light", family: "Tone", effects: [["temperature", -34], ["contrast", 9]] },
  { name: "High contrast", family: "Cinema", effects: [["contrast", 35], ["saturation", -18], ["vignette", 28]] },
  { name: "Silver", family: "Monochrome", effects: [["grayscale", 100], ["contrast", 24]] },
  { name: "Amber film", family: "Film", effects: [["sepia", 58], ["saturation", -20], ["vignette", 25]] },
  { name: "Soft colors", family: "Portrait", effects: [["contrast", -15], ["saturation", -24], ["brightness", 12]] },
  { name: "Bright color", family: "Color", effects: [["saturation", 38], ["contrast", 10]] },
  { name: "Soft blur", family: "Blur", effects: [["blur", 22]] },
  { name: "Glow", family: "Light", effects: [["glow", 30]] },
  { name: "Offset colors", family: "Glitch", effects: [["glitch", 42]] },
  { name: "Ripple", family: "Distort", effects: [["distort", 24]] },
  { name: "Shake", family: "Motion", effects: [["shake", 38]] },
  { name: "Vignette", family: "Style", effects: [["vignette", 55]] },
  { name: "Invert", family: "Style", effects: [["invert", 100]] },
];

export const audioLooks: [MediaOperation, string, string][] = [
  ["denoise", "Denoise", "Cleanup"], ["loudness", "Level loudness", "Cleanup"],
  ["enhance-voice", "Enhance voice", "Cleanup"], ["isolate", "Voice only", "Separation"],
  ["remove-voice", "No voice", "Separation"], ["telephone", "Telephone", "Tone"],
  ["robot", "Robot", "Voice"], ["high-voice", "High voice", "Voice"], ["reverb", "Room reverb", "Space"],
];
export const effectsFromLook = (name: string) =>
  looks.find(l => l.name === name)?.effects.map(([kind, amount]): StudioEffect => ({ id: id(), kind, amount, enabled: true })) ?? [];

export function StudioShelves({ panel, audition, onAudition, onApply, onTransition, onAdjustment, onProcess, onLut, scope }: {
  panel: "filters" | "effects" | "transitions" | "adjustments";
  audition: string | null;
  onAudition: (name: string | null) => void;
  onApply: (name: string) => void;
  onTransition: (kind: NonNullable<StudioClip["transition"]>["kind"]) => void;
  onAdjustment: () => void;
  onProcess?: (kind: MediaOperation) => void;
  onLut?: (file: File) => void;
  scope: string;
}) {
  const { t } = useI18n();
  const [search, setSearch] = useState("");
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [audio, setAudio] = useState(false);
  const storageKey = `prompthon:effect-favorites:${scope}`;
  const [favorites, setFavorites] = useState<string[]>(() => {
    try { const value = JSON.parse(localStorage.getItem(storageKey) ?? "[]"); return Array.isArray(value) ? value : []; } catch { return []; }
  });
  const toggle = (name: string) => {
    const next = favorites.includes(name) ? favorites.filter(x => x !== name) : [...favorites, name];
    setFavorites(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch {}
  };
  const matches = (name: string, family: string) =>
    (!favoriteOnly || favorites.includes(name)) && [t(name), t(family)].join(" ").toLowerCase().includes(search.toLowerCase());
  if (panel === "transitions") return <div className="vs-shelf">
    <p className="vs-small vs-muted">{t("Select adjacent visual clips or drag to a cut.")}</p>
    {clipTransitionKinds.map(kind => <button className="vs-shelf-tile" key={kind} draggable
      onDragStart={e => e.dataTransfer.setData("application/x-prompthon-transition", kind)}
      onClick={() => onTransition(kind)}><span className={`vs-transition-sample ${kind}`} aria-hidden="true" />{t(kind)}</button>)}
  </div>;
  if (panel === "adjustments") return <div className="vs-shelf">
    <button className="vs-shelf-tile" onClick={onAdjustment}><Plus size={16} />{t("Adjustment layer")}</button>
    {onLut && <label className="vs-upload"><Wand2 size={16} />{t("Import .cube LUT")}
      <input type="file" accept=".cube" onChange={e => { const file = e.target.files?.[0]; if (file) onLut(file); e.target.value = ""; }} />
    </label>}
  </div>;
  return <div className="vs-shelf">
    <div className="vs-row">
      <input aria-label={t("Search effects")} placeholder={t("Search effects")} value={search} onChange={e => setSearch(e.target.value)} />
      <button type="button" aria-label={t("Favorites")} aria-pressed={favoriteOnly} onClick={() => setFavoriteOnly(!favoriteOnly)}><Bookmark size={14} /></button>
    </div>
    {panel === "effects" && onProcess && <div className="vs-tabs">
      <button aria-pressed={!audio} onClick={() => setAudio(false)}>{t("Picture effects")}</button>
      <button aria-pressed={audio} onClick={() => setAudio(true)}>{t("Audio effects")}</button>
    </div>}
    {(panel !== "effects" || !audio || !onProcess) ? looks.filter(l => matches(l.name, l.family) &&
      (panel === "filters" ? !["Blur", "Light", "Glitch", "Distort", "Motion", "Style"].includes(l.family) : true)).map(l => (
        <div key={l.name} className={`vs-look ${audition === l.name ? "active" : ""}`}>
          <button className="vs-look-label" draggable onDragStart={e => e.dataTransfer.setData(
            panel === "filters" ? "application/x-prompthon-look" : "application/x-prompthon-effect", l.name)}
            onClick={() => onAudition(audition === l.name ? null : l.name)}
            onDoubleClick={() => onApply(l.name)}><b>{t(l.name)}</b><small>{t(l.family)}</small></button>
          <button title={t("Favorites")} aria-label={t("Favorites") + " " + t(l.name)} aria-pressed={favorites.includes(l.name)} onClick={() => toggle(l.name)}><Bookmark size={14} /></button>
          <button title={t("Apply effect")} aria-label={t("Apply effect") + " " + t(l.name)} onClick={() => onApply(l.name)}><Plus size={16} /></button>
        </div>
      )) : audioLooks.filter(([, name, family]) => matches(name, family)).map(([kind, name, family]) =>
        <div className="vs-look" key={kind}><button className="vs-look-label" onClick={() => onProcess(kind)}><b>{t(name)}</b><small>{t(family)}</small></button>
          <button title={t("Favorites")} aria-label={t("Favorites") + " " + t(name)} aria-pressed={favorites.includes(name)} onClick={() => toggle(name)}><Bookmark size={14} /></button></div>
      )}
  </div>;
}
