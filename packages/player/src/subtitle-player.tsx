"use client";
import React, { createContext, forwardRef, useContext, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { importSubtitles, projectData, segments, subtitleTracks, SUBTITLE_LIMIT } from "@prompthon/promeo-contracts";
import { PROMEO_EXTENSION, repackVideoArchive } from "@prompthon/promeo-encoder";
import type { PlayableVideoArchive } from "@prompthon/promeo-renderer/archive";
import type { PlayerRef } from "@prompthon/promeo-renderer/player";
import { VideoPlayer } from "./document-player.js";
import { PresentationPlayer } from "./presentation-player.js";
import { PlayerIcon } from "./player-icons.js";
import { fileKind } from "./formats.js";
import { AgentHost, EditorContext } from "./marker-tools.js";
import { EditSession } from "./edit-session.js";
import type { SceneOptions } from "./scene-player.js";
import type { VideoPlayerProps } from "./archive-player.js";

type Props = SceneOptions & Omit<VideoPlayerProps, "document" | "resolveAsset"> & {
  playback: PlayableVideoArchive;
  saveSource?: (document: PlayableVideoArchive["document"]) => Promise<Blob>;
  presentationControls?: boolean;
  archiveKey?: CryptoKey;
};

export const SaveTarget = createContext<HTMLElement | null>(null);

export const SubtitlePlayer = forwardRef<PlayerRef, Props>(function SubtitlePlayer(
  { playback, archiveKey, presentationControls, subtitleMode = "auto", saveSource, ...props }, ref,
) {
  const host = useContext(AgentHost);
  const [editor] = useState(()=>new EditSession(playback.document));
  const {current:{document:project, number:version}} = useSyncExternalStore(editor.subscribe, editor.snapshot, editor.snapshot);
  const [mode, setMode] = useState(subtitleMode);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const saveTarget = useContext(SaveTarget);
  const popover = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, []);
  const tracks = useMemo(() => subtitleTracks(segments(project.graph)), [project]);
  const chinese = presentationControls && /^zh/i.test(projectData(project.graph).locale);
  const track = tracks.imported[0];
  const original = tracks.original.length > 0;
  const compact = presentationControls && props.controls !== false;
  const label = chinese ? "字幕" : "Subtitles";
  const save = chinese ? "另存为 .promeo" : "Save .promeo";
  useEffect(() => {
    if (!expanded) return;
    function outside(e: PointerEvent) {
      if (!popover.current?.contains(e.target as Node)) setExpanded(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setExpanded(false);
      toggle.current?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", escape, true);
    };
  }, [expanded]);

  async function run(action: (current: () => boolean) => Promise<void>) {
    const request = ++generation.current;
    const current = () => request === generation.current;
    setError("");
    setBusy(true);
    try {
      await action(current);
    } catch (cause) {
      if (current()) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (current()) setBusy(false);
    }
  }

  function importFile(file: File) {
    const revision = editor.snapshot().revision;
    void run(async current => {
      if (file.size > SUBTITLE_LIMIT) throw new Error("The SRT file exceeds 2 MiB.");
      const source = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      if (!current()) return;
      editor.check(revision);
      editor.subtitles(importSubtitles(project, source, file.name), file.name);
      setMode("auto");
    });
  }

  function download() {
    void run(async current => {
      const snapshot = editor.forSave();
      const copy = saveSource ? await saveSource(snapshot) : await repackVideoArchive(playback, snapshot, archiveKey);
      if (!current()) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(copy);
      const name = projectData(project.graph).name.replace(/[/\\]/g, "_");
      const stem = fileKind(name) === "project" ? name : name.replace(/\.[^.]+$/, "");
      link.download = (stem || name) + (version > 1 ? ".v" + version : "") + PROMEO_EXTENSION;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
  }

  const controls = <div className="promeo-subtitles" role="group" aria-label={label}
      style={compact ? undefined : { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <input hidden ref={picker} aria-label="SRT file" type="file" accept=".srt,application/x-subrip"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) importFile(file);
        }} />
      <button type="button" onClick={() => picker.current?.click()} disabled={busy}>
        {chinese ? (track ? "替换字幕" : "导入字幕") : (track ? "Replace subtitles" : "Import subtitles")}
      </button>
      {(original || track) && <select aria-label="Subtitle track" style={{ maxWidth: "100%" }}
        value={mode} onChange={event => setMode(event.target.value as typeof mode)}>
        <option value="auto">{track?.data.name ?? (chinese ? "原有字幕" : "Original subtitles")}</option>
        {original && track && <option value="original">{chinese ? "原有字幕" : "Original subtitles"}</option>}
        <option value="off">{chinese ? "关闭字幕" : "Subtitles off"}</option>
      </select>}
      <button type="button" onClick={download} disabled={busy} style={{ marginLeft: "auto" }}>{save}</button>
      {error && <div role="alert">{error}</div>}
    </div>;
  const tools = <div ref={popover}>
    <button type="button" ref={toggle} aria-label={label} title={label} aria-controls={panelId}
      aria-expanded={expanded} data-active={Boolean((track || original) && mode !== "off")}
      onClick={() => setExpanded(open => !open)}>
      <PlayerIcon name="cc" size={21} />
    </button>
    <section className="promeo-caption-panel" id={panelId} hidden={!expanded}>
      <header><strong>{label}</strong>
        <button type="button" aria-label={chinese ? "关闭面板" : "Close panel"}
          onClick={() => { setExpanded(false); toggle.current?.focus(); }}><PlayerIcon name="close" size={16} /></button>
      </header>
      {controls}
    </section>
  </div>;
  const playbackProps = { ...props, ref, document: project, resolveAsset: playback.resolveAsset, subtitleMode: mode };
  return <>
    {presentationControls
      ? <EditorContext.Provider value={compact && host ? editor : null}>
          <PresentationPlayer {...playbackProps} tools={compact ? tools : undefined} />
        </EditorContext.Provider>
      : <VideoPlayer {...playbackProps} />}
    {!compact && controls}
    {compact && error && !expanded && <div role="alert">{error}</div>}
    {saveTarget && createPortal(<button type="button" aria-label={save} title={save} onClick={download} disabled={busy}>
      <PlayerIcon name="save" />
    </button>, saveTarget)}
  </>;
});
