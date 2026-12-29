"use client";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { projectData } from "@prompthon/promeo-contracts";
import { importArchiveKey, VideoArchiveError, type PlayableVideoArchive } from "./archive.js";
import { fileKind, mediaExtensions } from "./formats.js";
import { MediaPlayer, type MovieSource } from "./media-player.js";
import type { SceneOptions } from "./scene-player.js";
import { VideoArchivePlayer } from "./archive-player.js";
import { SaveTarget } from "./subtitle-player.js";
import { PlayerIcon } from "./player-icons.js";
import { AgentHost, type PlayerAgent } from "./marker-tools.js";

const defaultAgent: PlayerAgent = {};

function Unlock({ error, onKey }: { error: Error; onKey: (key: CryptoKey) => void }) {
  const [message, setMessage] = useState(error.message);
  return <div role="alert">
    <p>{message}</p>
    <input type="file" aria-label="Project key" onChange={async event => {
      const input = event.currentTarget;
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      input.disabled = true;
      try {
        if (file.size !== 32) throw new Error("Select a 32-byte Promeo key file.");
        const key = await importArchiveKey(new Uint8Array(await file.arrayBuffer()));
        if (input.isConnected) onKey(key);
      } catch (cause) {
        setMessage((cause as Error).message);
      } finally {
        input.disabled = false;
      }
    }} />
  </div>;
}

export function ProjectViewer({ sample = null, interactiveStops, logo, openProject, windowControlsInset, openError, agent = defaultAgent, sceneHost, renderBlock, onComplete,
  progressStore, progressScope, progressSync, onProgressError }: SceneOptions & {
  sample?: Blob | MovieSource | null; interactiveStops?: boolean; logo?: string; openProject?: () => void;
  agent?: PlayerAgent | false;
  /** Reserve space for a host window's native controls in the draggable title bar. */
  windowControlsInset?: number;
  openError?: string;
}) {
  const [archive, setArchive] = useState(sample);
  const [selection,setSelection] = useState(0);
  const [archiveKey, setArchiveKey] = useState<CryptoKey>();
  const [title, setTitle] = useState("");
  const [ratio, setRatio] = useState(16 / 9);
  const [chinese, setChinese] = useState(() => typeof navigator !== "undefined" && /^zh/i.test(navigator.language));
  const [saveTarget, setSaveTarget] = useState<HTMLDivElement | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const input = useMemo(() => {
    if (!archive) return null;
    const name = "name" in archive ? archive.name : "";
    const kind = archive instanceof Blob ? fileKind(name, archive.type) : "video";
    if (kind === "project") return null;
    const locale = typeof navigator !== "undefined" && /^zh/i.test(navigator.language) ? "zh" as const : "en" as const;
    return {source: archive, kind, name: name || (kind === "video" ? "Video" : "PowerPoint"), locale} as const;
  },[archive]);
  const ready = useCallback(({ document }: PlayableVideoArchive) => {
    const project = projectData(document.graph);
    setTitle(project.name);
    setRatio(project.width / project.height);
    setChinese(/^zh/i.test(project.locale));
  },[]);
  const select = (file?: File) => {
    if (!file) return;
    setTitle(file.name);
    setArchiveKey(undefined);
    setSelection(n => n + 1);
    setArchive(file);
  };
  const open = openProject ?? (() => picker.current?.click());
  const openLabel = chinese ? "打开工程、视频或 PowerPoint" : "Open project, video or PowerPoint";
  return (
    <main className="promeo" lang={chinese ? "zh" : "en"} data-titlebar={windowControlsInset ? "" : undefined}
      style={{ "--project-ratio": ratio, "--window-inset": (windowControlsInset ?? 0) + "px" } as React.CSSProperties}
      onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }}
      onDrop={e => { e.preventDefault(); select(e.dataTransfer.files[0]); }}>
      <style>{`
        .promeo {
          --room: max(160px,100dvh - 148px);
          box-sizing:border-box; min-height:100dvh; padding:0 clamp(14px,2.6vw,42px);
          display:grid; align-items:center; background:#101214; color:#f5f6f7; color-scheme:dark;
          font:14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
        }
        .promeo-shell {
          width:100%; min-width:0; margin:auto;
          max-width:min(1600px,max(700px,var(--room) * var(--project-ratio)));
        }
        .promeo-shell>.promeo-deck:not(:fullscreen)>[data-promeo-presentation-surface] {
          margin:auto; max-width:calc(var(--room) * var(--project-ratio)); overflow:hidden; border-radius:10px;
          background:#08090a; box-shadow:0 2px 22px #0003;
        }
        .promeo-header {height:64px; display:flex; align-items:center; gap:6px}
        .promeo-header h1 {display:flex; align-items:center; gap:9px; font-weight:650; font-size:18px; letter-spacing:-.65px; margin:0}
        .promeo-header h1 img {width:26px; height:26px}
        .promeo-header>span {
          color:#b1b8bd; font-size:14px; margin:0 12px; padding-left:18px; border-left:1px solid #ffffff26;
          overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;
        }
        .promeo-header>div {display:flex}
        .promeo-header button,.promeo-start button {
          cursor:pointer; border:0; display:flex; gap:7px; align-items:center; justify-content:center;
          background:none; color:#d9dee0; padding:0 9px; height:34px; font:500 13px system-ui,sans-serif; border-radius:8px;
        }
        .promeo-header>button {background:#ffffff0b; box-shadow:inset 0 0 0 1px #ffffff13; padding-inline:12px}
        .promeo-header button:hover {background:#ffffff17; color:white}
        .promeo-header button:focus-visible,.promeo-start button:focus-visible {outline:2px solid #83f3be; outline-offset:2px}
        .promeo[data-titlebar] {position:relative; --room:calc(100dvh - 138px); padding:60px 20px 0}
        .promeo[data-titlebar] .promeo-header,.promeo[data-titlebar]:has(.promeo-start)::before {
          position:absolute; inset:0 0 auto; height:60px; padding:0 18px 0 var(--window-inset);
          -webkit-app-region:drag; user-select:none;
        }
        .promeo[data-titlebar]:has(.promeo-start)::before {content:""}
        .promeo[data-titlebar] .promeo-header button {-webkit-app-region:no-drag}
        .promeo [role=alert] {color:#ffb9aa; overflow-wrap:anywhere}
        .promeo-start {display:grid; justify-items:center; text-align:center; gap:14px}
        .promeo-start h1 {margin:0; font-size:27px; font-weight:600; letter-spacing:-1px}
        .promeo-start p {margin:0; color:#a4adb3; font-size:13px}
        .promeo-start button {margin:12px 0 0; height:40px; padding:0 20px; background:#83f3be; color:#0c251b; font-size:14px; font-weight:600}
        .promeo-start button:hover {background:#acffdb}
        @media(max-width:712px) {
          .promeo {--room:max(120px,100dvh - 188px)}
          .promeo[data-titlebar] {--room:calc(100dvh - 182px)}
          .promeo-header {height:54px}
          .promeo-header h1 span,.promeo-header>button span {display:none}
          .promeo-header>span {border:none; padding-left:0; margin:0 2px; font-size:13px}
          .promeo-header>button {padding-inline:9px}
        }
      `}</style>
      <div className="promeo-shell">
        <input hidden ref={picker} type="file" aria-label="Project archive" accept={[".prv",".promeo",".zip","application/zip","video/*",...mediaExtensions.map(ext=>"."+ext)].join(",")}
          onChange={event => { select(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
        {archive ? <>
          <header className="promeo-header">
            <h1 aria-label="Promeo Player">{logo && <img src={logo} alt="" />}<span>Promeo</span></h1>
            <span title={title}>{title}</span>
            <div ref={setSaveTarget} />
            <button type="button" onClick={open} title={openLabel} aria-label={openLabel}>
              <PlayerIcon name="folder" size={17} /><span>{chinese ? "打开" : "Open"}</span>
            </button>
          </header>
          <AgentHost.Provider value={agent}><SaveTarget.Provider value={saveTarget}>
            {input ? <MediaPlayer key={selection} input={input} onReady={ready} interactiveStops={interactiveStops} /> :
            <VideoArchivePlayer progressStore={progressStore} progressScope={progressScope} progressSync={progressSync}
              onProgressError={onProgressError} sceneHost={sceneHost} renderBlock={renderBlock} onComplete={onComplete} source={archive instanceof Blob ? archive : null} archiveKey={archiveKey} controls subtitleControls presentationControls interactiveStops={interactiveStops}
              renderError={error => error instanceof VideoArchiveError &&
                ["archive_key_required", "archive_auth_failed"].includes(error.code)
                ? <Unlock key={error.code} error={error} onKey={setArchiveKey} />
                : <div role="alert">{error.message}</div>}
              onReady={ready} />}
          </SaveTarget.Provider></AgentHost.Provider>
        </> : <section className="promeo-start">
          {logo && <img src={logo} width={76} height={76} alt="" />}
          <h1>Promeo Player</h1>
          {openError && <div role="alert">{openError}</div>}
          <button type="button" onClick={open}><PlayerIcon name="folder" />{openLabel}</button>
          <p>{chinese ? "或拖入 Promeo 工程、视频、.ppt 或 .pptx 文件" : "Or drop a Promeo project, video, .ppt or .pptx file here"}</p>
        </section>}
      </div>
    </main>
  );
}
