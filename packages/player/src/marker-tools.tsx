"use client";
import React, {createContext, useEffect, useId, useRef, useState} from "react";
import type {EditSession} from "./edit-session.js";
import {PlayerIcon} from "./player-icons.js";
import type {PlayerTools} from "./webmcp.js";
import {positionAt, type presentationTimeline} from "./presentation-timeline.js";

export interface PlayerAgent {
  connect?: (tools:PlayerTools) => void | (() => void);
  onRequest?: (context:ReturnType<EditSession["context"]>) => void | Promise<void>;
}
export const AgentHost = createContext<PlayerAgent | false>(false);
export const EditorContext = createContext<EditSession | null>(null);

function timecode(frame: number, fps: number) {
  const ms = Math.round(frame * 1000 / fps);
  const mm = Math.floor(ms / 60000);
  return [mm, Math.floor(ms / 1000) % 60].map(n=>String(n).padStart(2,"0")).join(":") +
    "." + String(ms % 1000).padStart(3,"0");
}

function RequestForm({editor, zh, host}: {editor:EditSession; zh:boolean; host:PlayerAgent}) {
  const {request} = editor.snapshot();
  const [draft,setDraft] = useState(request ?? "");
  const [notice,setNotice] = useState("");
  async function submit(e:React.FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    const context = editor.request(draft);
    const selected = context.selected!;
    window.dispatchEvent(new CustomEvent("promeo:agent-request", {detail:context}));
    if (host.onRequest) {
      try {
        await host.onRequest(context);
        setNotice(zh ? "请求已交给 Agent" : "Request sent to the agent");
      } catch {
        setNotice(zh ? "发送失败，请重试。需求已保留在标记上。" : "Could not send. Your request is still on this marker.");
      }
      return;
    }
    const ref = "Promeo · V" + context.version + " · " + timecode(selected.frame,context.fps);
    const message = ref + "\n" + draft.trim() + "\n" +
      (zh ? "请用 promeo_get_context 核对选中的标记，再用 promeo_insert_content 创建新版本。"
          : "Use promeo_get_context to verify the selection, then promeo_insert_content to create a version.") +
      "\nmarkerId=" + selected.markerId + " revision=" + context.revision;
    try {
      await navigator.clipboard.writeText(message);
      setNotice(zh ? "已复制，粘贴到 Agent 对话即可。" : "Copied. Paste into your agent chat.");
    } catch {
      setNotice(zh ? "需求已标记。请让 Agent 读取当前标记。" : "Request attached. Ask the agent to read this marker.");
    }
  }
  return <form onSubmit={submit}>
    <textarea rows={3} value={draft} maxLength={1200}
      aria-label={zh ? "标记处的修改需求" : "Edit request at marker"}
      placeholder={zh ? "想在这里加什么？" : "What would you like to add here?"}
      onChange={e=>{setDraft(e.target.value); setNotice("");}}
      onKeyDown={e=>{if ((e.metaKey || e.ctrlKey) && e.key === "Enter") e.currentTarget.form?.requestSubmit();}} />
    <footer>
      <button type="button" className="promeo-remove" onClick={()=>editor.remove()}>
        {zh ? "移除标记" : "Remove mark"}
      </button>
      <button type="submit" disabled={!draft.trim()}>
        {host.onRequest ? (zh ? "发送给 Agent" : "Send to agent") : (zh ? "复制给 Agent" : "Copy for agent")}
      </button>
    </footer>
    {notice && <div role="status">{notice}</div>}
  </form>;
}

export function MarkerTools({editor, timeline, fps, slides, zh}: {
  editor:EditSession; timeline:ReturnType<typeof presentationTimeline>; fps:number; slides:boolean; zh:boolean;
}) {
  const {current, versions, panel} = editor.snapshot();
  const host = React.useContext(AgentHost);
  const selected = current.markers.find(m=>m.id === current.selected);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const label = zh ? "在此标记" : "Add marker here";
  const versionLabel = zh ? "版本" : "Versions";
  const describe = (frame: number) => {
    const pos = positionAt(timeline, frame);
    const page = zh ? "第 " + (pos.page + 1) + " 页" : "Page " + (pos.page + 1);
    return (timeline.pages.length > 1 ? page + " · " : "") + timecode(frame,fps);
  };
  useEffect(()=>{
    if (!panel) return;
    const close = (e:PointerEvent) => { if (!root.current?.contains(e.target as Node)) editor.panel(); };
    const escape = (e:KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      e.preventDefault();
      editor.panel();
    };
    document.addEventListener("pointerdown",close);
    window.addEventListener("keydown",escape,true);
    return ()=>{ document.removeEventListener("pointerdown",close); window.removeEventListener("keydown",escape,true); };
  },[panel,editor]);
  return <div ref={root} className="promeo-marks">
    <div className="promeo-pins">
      {current.markers.map(mark=>{
        const value = slides ? positionAt(timeline,mark.frame).page : mark.frame;
        const max = slides ? timeline.pages.length - 1 : timeline.lastFrame;
        const ratio = value / Math.max(1,max);
        return <button type="button" key={mark.id} className="promeo-pin"
          aria-pressed={mark.id===current.selected} aria-label={(zh ? "定位标记 " : "Go to marker ") + describe(mark.frame)}
          title={describe(mark.frame)} onClick={()=>editor.select(mark.id)}
          style={{left:"calc(" + ratio*100 + "% + " + (5-ratio*10) + "px)"}} />;
      })}
    </div>
    {current.number > 1 || versions.length > 1 || current.markers.length > 0 ?
      <button className="promeo-versions" type="button" title={versionLabel} aria-label={versionLabel + " · V" + current.number}
        aria-haspopup="dialog" aria-expanded={panel === "versions"}
        onClick={()=>editor.panel(panel === "versions" ? undefined : "versions")}>
        V{current.number}<PlayerIcon name="down" size={13}/>
      </button> : null}
    <button type="button" className="promeo-mark" title={label+" (M)"} aria-label={label}
      aria-keyshortcuts="M" aria-expanded={panel === "marker"} aria-controls={id}
      disabled={current.markers.length>=500} onClick={()=>editor.mark()}>
      <PlayerIcon name="mark" size={20} />
    </button>
    {panel && <section id={id} role="dialog" className="promeo-mark-panel"
      aria-label={panel === "marker" ? label : versionLabel}>
      <header><strong>{panel === "marker" ? (zh ? "编辑标记" : "Edit marker") : versionLabel}</strong>
        <button type="button" aria-label={zh ? "关闭" : "Close"} onClick={()=>editor.panel()}><PlayerIcon name="close" size={16}/></button>
      </header>
      {panel === "marker" && selected && host && <>
        <select value={current.selected} aria-label={zh ? "标记位置" : "Marker position"} onChange={e=>editor.select(e.target.value)}>
          {current.markers.map((m,i)=><option key={m.id} value={m.id}>#{i+1} · {describe(m.frame)}</option>)}
        </select>
        <RequestForm key={selected.id} editor={editor} host={host} zh={zh}/>
      </>}
      {panel === "versions" && [...versions].reverse().map(v=>
        <button type="button" className="promeo-version" key={v.number} aria-pressed={v.number===current.number}
          onClick={()=>editor.switchTo(v.number)}>
          <b>V{v.number}</b><span>{v.title}</span>
          {v.number===current.number && <PlayerIcon name="check" size={16}/>}
        </button>)}
    </section>}
  </div>;
}
