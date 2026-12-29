import React, { useEffect, useState } from "react";
import type { AssetRef } from "@prompthon/promeo-contracts";
import type { EditorServices, WorkspaceSound } from "@prompthon/promeo-studio-core";
import { useI18n } from "./i18n.js";

export function SoundLibrary({ service, project, assets, onUse }: {
  service: NonNullable<EditorServices["audioLibrary"]>;
  project: string;
  assets: AssetRef[];
  onUse: (asset: AssetRef, kind: WorkspaceSound["kind"]) => void;
}) {
  const { t } = useI18n();
  const [items, setItems] = useState<WorkspaceSound[]>([]);
  const [choice, setChoice] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const choices = assets.filter(asset => asset.mimeType.startsWith("audio/"));
  useEffect(() => {
    let live = true;
    void service.list().then(value => { if (live) setItems(value.items); }, e => { if (live) setMessage(e.message); });
    return () => { live = false; };
  }, [service]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage("");
    try { await action(); } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  };
  return <details className="vs-sound-library">
    <summary>{t("Workspace sounds and voices")}</summary>
    {choices.length > 0 && <div className="vs-row">
      <select aria-label={t("Choose audio to save")} value={choice} onChange={e => setChoice(e.target.value)}>
        <option value="">{t("Choose media")}</option>
        {choices.map(asset => <option key={`${asset.id}@${asset.version}`} value={`${asset.id}@${asset.version}`}>{asset.name}</option>)}
      </select>
      {(["sound","voice"] as const).map(kind => <button type="button" key={kind} disabled={!choice || busy} onClick={() => {
        const asset = choices.find(a => `${a.id}@${a.version}` === choice);
        if (!asset) return;
        const title = window.prompt(t("Name"), asset.name.replace(/\.[^.]+$/, ""))?.trim();
        if (!title) return;
        void run(async () => {
          const result = await service.add({ title, kind, asset, projectId: project });
          setItems(values => values.some(v => v.id === result.id) ? values : [...values, result]);
        });
      }}>{t(kind === "sound" ? "Save sound" : "Save voice")}</button>)}
    </div>}
    {items.map(item => <div className="vs-effect-card vs-row" key={item.id}>
      <span>{item.title}</span><span className="vs-spacer" />
      <button type="button" disabled={busy} onClick={() => void run(async () => onUse(await service.copy(item.id, project), item.kind))}>
        {t(item.kind === "voice" ? "Use voice" : "Insert sound")}</button>
      <button type="button" disabled={busy} aria-label={t("Remove") + " " + item.title}
        onClick={() => void run(async () => { await service.remove(item.id); setItems(values => values.filter(v => v.id !== item.id)); })}>×</button>
    </div>)}
    {!items.length && <p className="vs-muted vs-small">{t("Save an audio asset to reuse it in other local projects.")}</p>}
    {message && <p className="vs-error" role="alert">{t(message)}</p>}
  </details>;
}
