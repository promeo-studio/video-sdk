import React, { useEffect, useId, useRef, useState } from "react";
import type { AssetRef, RatePoint } from "@prompthon/promeo-contracts";
import type {
  EditorModelKind, EditorServices, MediaOperation, MediaRange, MediaTask, MediaTaskInput, MediaTools,
} from "@prompthon/promeo-studio-core";
import { useI18n } from "./i18n.js";

const active = (job?: MediaTask) => job?.status === "queued" || job?.status === "running";
const models: Partial<Record<MediaOperation, EditorModelKind>> = {
  captions: "whisper", speech: "kokoro", cutout: "sam2", enhance: "realesrgan", isolate: "demucs", "remove-voice": "demucs",
};
export const mediaLabels: Partial<Record<MediaOperation, string>> = {
  captions: "Generate captions", speech: "Text to speech", retime: "Speed curve", colorkey: "Chroma key",
  lumakey: "Luma key", "extract-audio": "Save clip audio", "enhance-voice": "Enhance voice",
  "high-voice": "High voice", "remove-voice": "No voice", isolate: "Voice only", lut: "Apply LUT",
  cutout: "Remove background", transcode: "Prepare playable copy", proxy: "Create proxy",
};
const sources: Record<EditorModelKind, string> = {
  whisper: "https://huggingface.co/ggerganov/whisper.cpp",
  kokoro: "https://huggingface.co/hexgrad/Kokoro-82M",
  pocket: "https://github.com/kyutai-labs/pocket-tts",
  sam2: "https://github.com/facebookresearch/sam2",
  realesrgan: "https://github.com/xinntao/Real-ESRGAN",
  demucs: "https://github.com/facebookresearch/demucs",
};

export function MediaSetup({ services }: { services: EditorServices["media"] }) {
  const { t } = useI18n();
  const [tools, setTools] = useState<MediaTools>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void services.tools().then(result => { if (live) setTools(result); }, e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [services]);
  const update = async (kind: EditorModelKind, path: string | null) => {
    setBusy(true);
    setError("");
    try { setTools(await services.configure(kind, path)); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return <section className="vs-model-settings">
    {!tools ? <p>{t("Loading…")}</p> : <>
      <p>{t(tools.ffmpeg ? "FFmpeg ready" : "Install FFmpeg for local media tools.")}</p>
      {tools.models.map(m => <article className="vs-effect-card" key={m.kind}>
        <div className="vs-row"><strong>{m.kind}</strong><span className="vs-spacer" />
          <a href={sources[m.kind]} target="_blank" rel="noreferrer">{t("Get model")}</a>
          {m.model && <button disabled={busy} onClick={() => void update(m.kind, null)}>{t("Remove")}</button>}
        </div>
        <small className="vs-muted">{m.model ?? t("No model configured")} · {t(m.ready ? "Ready" : "Setup needed")}</small>
        <form className="vs-row" onSubmit={e => {
          e.preventDefault();
          const path = String(new FormData(e.currentTarget).get("path")).trim();
          if (path) void update(m.kind, path);
        }}>
          <input name="path" placeholder={t("Absolute model path")} aria-label={t("Absolute model path") + " " + m.kind} required />
          <button disabled={busy}>{t("Save")}</button>
        </form>
      </article>)}
    </>}
    {error && <p className="vs-error" role="alert">{t(error)}</p>}
  </section>;
}

export function RateGraph({ points, frames, onChange }: {
  points: RatePoint[]; frames: number; onChange: (points: RatePoint[]) => void;
}) {
  const { t } = useI18n();
  const graph = useRef<SVGSVGElement>(null);
  const coords = (p: RatePoint) => [10 + p.frame * 260 / frames, 108 - (p.rate - 0.25) * 96 / 3.75];
  const update = (index: number, p: RatePoint) => onChange(points.map((point, i) => i === index ? p : point));
  const [draft, setDraft] = useState<{ index: number; p: RatePoint }>();
  const current = draft ? points.map((p, i) => i === draft.index ? draft.p : p) : points;
  const maxPoints = Math.min(frames + 1, 12);
  const add = () => {
    const intervals = points.slice(1).map((p, i) => ({ a: points[i]!, b: p })).sort((x,y) => y.b.frame - y.a.frame - (x.b.frame - x.a.frame));
    const interval = intervals[0];
    if (points.length >= maxPoints || !interval || interval.b.frame - interval.a.frame <= 1) return;
    const p = { frame: Math.floor((interval.a.frame + interval.b.frame) / 2), rate: (interval.a.rate + interval.b.rate) / 2 };
    onChange([...points, p].sort((a, b) => a.frame - b.frame));
  };
  const change = (e: React.PointerEvent<SVGCircleElement>, index: number) => {
    if (!graph.current) return;
    const el = e.currentTarget;
    const rect = graph.current.getBoundingClientRect();
    const p = points[index]!;
    el.setPointerCapture(e.pointerId);
    let next = p;
    const move = (event: PointerEvent) => {
      const x = (event.clientX - rect.left) / rect.width * 280;
      const y = (event.clientY - rect.top) / rect.height * 120;
      const frame = index === 0 || index === points.length - 1 ? p.frame
        : Math.max(points[index - 1]!.frame + 1, Math.min(points[index + 1]!.frame - 1, Math.round((x - 10) * frames / 260)));
      next = { frame, rate: Math.max(0.25, Math.min(4, Math.round((0.25 + (108 - y) * 3.75 / 96) * 100) / 100)) };
      setDraft({ index, p: next });
    };
    const cleanup = () => {
      el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", finish);
      el.removeEventListener("pointercancel", cleanup); setDraft(undefined);
    };
    const finish = () => { cleanup(); update(index, next); };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", finish, { once: true });
    el.addEventListener("pointercancel", cleanup, { once: true });
  };
  return <div className="vs-curve">
    <div className="vs-row">
      <button type="button" onClick={() => onChange([{ frame: 0, rate: 1 }, { frame: frames, rate: 1 }])}>{t("Constant")}</button>
      <button type="button" onClick={() => onChange([{ frame: 0, rate: 0.5 }, { frame: frames, rate: 1.5 }])}>{t("Accelerate")}</button>
      <button type="button" onClick={() => onChange([{ frame: 0, rate: 1.5 }, { frame: frames, rate: 0.5 }])}>{t("Decelerate")}</button>
      <button type="button" disabled={points.length >= maxPoints} onClick={add}>{t("Add point")}</button>
    </div>
    <svg ref={graph} viewBox="0 0 280 120" role="img" aria-label={t("Speed graph")}>
      {[0.25, 1, 2, 3, 4].map(speed => <line key={speed} x1="10" x2="270"
        y1={coords({ frame: 0, rate: speed })[1]} y2={coords({ frame: 0, rate: speed })[1]}
        stroke="currentColor" opacity=".14" />)}
      <polyline points={current.map(p => coords(p).join(",")).join(" ")} fill="none" stroke="#f99860" strokeWidth="2" />
      {current.map((p, index) => {
        const [x, y] = coords(p);
        return <circle key={index} cx={x} cy={y} r="5" fill="currentColor" onPointerDown={e => change(e, index)} />;
      })}
    </svg>
    {points.map((p, index) => <div className="vs-row vs-rate-row" key={index}>
      <label>{t("Frame")}
        <input type="number" value={p.frame} disabled={index === 0 || index === points.length - 1}
          min={(points[index - 1]?.frame ?? -1) + 1} max={(points[index + 1]?.frame ?? frames + 1) - 1}
          onChange={e => { if (e.target.value) update(index, { ...p, frame: Math.max(points[index - 1]!.frame + 1, Math.min(points[index + 1]!.frame - 1, Number(e.target.value))) }); }} />
      </label>
      <label>{t("Speed")} <input type="number" min=".25" max="4" step=".05" value={p.rate}
        onChange={e => { if (e.target.value) update(index, { ...p, rate: Math.min(4, Math.max(0.25, Number(e.target.value))) }); }} /></label>
      {index > 0 && index < points.length - 1 && <button type="button" aria-label={t("Remove point")} onClick={() => onChange(points.filter((_, i) => i !== index))}>×</button>}
    </div>)}
  </div>;
}

export function MediaPanel({ service, project, operation, range, frames = 1, stored, media, onTools, onApply }: {
  service: EditorServices["media"];
  project: string;
  operation: MediaOperation;
  range?: MediaRange;
  frames?: number;
  stored?: Partial<MediaTaskInput>;
  media: AssetRef[];
  onTools: () => void;
  onApply: (job: MediaTask, input: MediaTaskInput) => void;
}) {
  const { t } = useI18n();
  const { resolve } = React.useContext(MediaResolveContext);
  const [tools, setTools] = useState<MediaTools>();
  const [job, setJob] = useState<MediaTask>();
  const [request, setRequest] = useState<MediaTaskInput>();
  const [initializing, setInitializing] = useState(false);
  const [error, setError] = useState("");
  const [language, setLanguage] = useState(stored?.language ?? "auto");
  const [text, setText] = useState(stored?.text ?? "");
  const [voice, setVoice] = useState(stored?.voice ?? "af_heart");
  const [sample, setSample] = useState(stored?.sample?.id ?? "");
  const [amount, setAmount] = useState(stored?.amount ?? 0.25);
  const [color, setColor] = useState(stored?.color ?? "#24b850");
  const [strokes, setStrokes] = useState<NonNullable<MediaTaskInput["strokes"]>>(stored?.strokes ?? []);
  const [include, setInclude] = useState(true);
  const [subject, setSubject] = useState<"person" | "object">(stored?.subject ?? "person");
  const [points, setPoints] = useState<RatePoint[]>(stored?.points?.at(-1)?.frame === frames
    ? stored.points : [{ frame: 0, rate: 1 }, { frame: frames, rate: 1 }]);
  const [preview, setPreview] = useState("");
  const [source, setSource] = useState("");
  const process = useId();
  const kind = operation === "speech" && voice === "sample" ? "pocket" : models[operation];
  const unavailable = tools && (kind && !tools.models.find(m => m.kind === kind)?.ready || operation !== "speech" && !tools.ffmpeg);
  const pending = initializing || active(job);
  useEffect(() => {
    let live = true;
    void service.tools().then(value => { if (live) setTools(value); }, e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [service]);
  useEffect(() => {
    if (!active(job) || !job) return;
    let live = true;
    const timer = window.setInterval(() => {
      void service.get(project, job.id).then(result => { if (live) setJob(result); }, e => { if (live) setError(e.message); });
    }, 700);
    return () => { live = false; clearInterval(timer); };
  }, [service, project, job?.id, job?.status]);
  useEffect(() => {
    if (!job?.asset) return;
    let live = true;
    void resolve(job.asset).then(url => { if (live) setPreview(url); }, e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [job?.asset, resolve]);
  const showSource = operation === "cutout" || operation === "colorkey";
  useEffect(() => {
    if (!showSource || !range?.asset) return;
    let live = true;
    void resolve(range.asset).then(url => { if (live) setSource(url); }, e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [showSource, range?.asset, resolve]);
  const start = async () => {
    setInitializing(true);
    setError("");
    setPreview("");
    try {
      const input: MediaTaskInput = {
        ...stored, operation, requestId: crypto.randomUUID(), range,
        ...(operation === "retime" ? { points, frames } : {}),
        ...(operation === "captions" ? { language } : {}),
        ...(operation === "speech" ? { text, voice, sample: voice === "sample" ? media.find(a => a.id === sample) : undefined } : {}),
        ...(["stabilize", "colorkey", "lumakey"].includes(operation) ? { amount, color } : {}),
        ...(operation === "cutout" ? { subject, strokes } : {}),
      };
      setRequest(input);
      setJob(await service.create(project, input));
    } catch (e) { setError((e as Error).message); }
    finally { setInitializing(false); }
  };
  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pending || (operation !== "cutout" && operation !== "colorkey")) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - box.x) / box.width));
    const y = Math.min(1, Math.max(0, (e.clientY - box.y) / box.height));
    if (operation === "cutout") setStrokes([...strokes.slice(-99), { x, y, include }]);
    else {
      const element = e.currentTarget.querySelector("video, img") as HTMLVideoElement | HTMLImageElement | null;
      if (!element) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const width = element instanceof HTMLVideoElement ? element.videoWidth : element.naturalWidth;
        const height = element instanceof HTMLVideoElement ? element.videoHeight : element.naturalHeight;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(element, Math.min(width - 1, Math.floor(x * width)), Math.min(height - 1, Math.floor(y * height)), 1, 1, 0, 0, 1, 1);
        setColor("#" + Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)).map(v => v.toString(16).padStart(2, "0")).join(""));
      } catch { setError(t("Choose a color manually for this source.")); }
    }
  };
  return <div className="vs-media-panel">
    <fieldset disabled={pending}>
      {operation === "retime" && <RateGraph points={points} frames={frames} onChange={setPoints} />}
      {operation === "captions" && <label className="vs-field">{t("Spoken language")}
        <select value={language} onChange={e => setLanguage(e.target.value)}>
          <option value="auto">{t("Auto detect")}</option><option value="en">English</option><option value="zh">中文</option>
          <option value="fr">Français</option><option value="ja">日本語</option><option value="es">Español</option>
        </select>
      </label>}
      {operation === "speech" && <>
        <label className="vs-field">{t("Script")}<textarea value={text} rows={6} maxLength={10000} onChange={e => setText(e.target.value)} /></label>
        <label className="vs-field">{t("Voice")}<select value={voice} onChange={e => setVoice(e.target.value)}>
          <option value="af_heart">Heart · English</option><option value="am_michael">Michael · English</option>
          <option value="zf_xiaobei">晓北 · 中文</option><option value="zm_yunxi">云希 · 中文</option>
          <option value="sample">{t("Use a voice sample")}</option>
        </select></label>
        {voice === "sample" && <label className="vs-field">{t("Voice sample")}<select value={sample} onChange={e => setSample(e.target.value)}>
          <option value="">{t("Choose media")}</option>{media.filter(a => a.mimeType.startsWith("audio/")).map(a => <option key={`${a.id}@${a.version}`} value={a.id}>{a.name}</option>)}
        </select></label>}
      </>}
      {operation === "cutout" && <div className="vs-row">
        <label className="vs-field">{t("Subject")}<select value={subject} onChange={e => setSubject(e.target.value as typeof subject)}>
          <option value="person">{t("Person")}</option><option value="object">{t("Object")}</option></select></label>
        <button type="button" aria-pressed={include} onClick={() => setInclude(true)}>{t("Keep point")}</button>
        <button type="button" aria-pressed={!include} onClick={() => setInclude(false)}>{t("Remove point")}</button>
        <button type="button" onClick={() => setStrokes([])}>{t("Reset")}</button>
      </div>}
      {source && <div className="vs-media-source" onPointerDown={point}>
        {range?.still ? <img src={source} alt={t("Source")} /> : <video muted preload="metadata" src={source}
          onLoadedMetadata={e => { e.currentTarget.currentTime = range?.sourceStart ?? 0; }} />}
        {strokes.map((p,i) => <i key={i} className={p.include ? "keep" : "erase"} style={{ left: p.x * 100 + "%", top: p.y * 100 + "%" }} />)}
      </div>}
      {operation === "colorkey" && <label className="vs-field">{t("Key color")}<input type="color" value={color} onChange={e => setColor(e.target.value)} /></label>}
      {["stabilize", "colorkey", "lumakey"].includes(operation) && <label className="vs-field">{t("Strength")}
        <input type="range" min=".01" max="1" step=".01" value={amount} onChange={e => setAmount(Number(e.target.value))} /></label>}
    </fieldset>
    {unavailable && <div className="vs-row"><span>{t("This tool needs local setup.")}</span><button onClick={onTools}>{t("Local tools")}</button></div>}
    {pending && <div className="vs-row">
      <progress value={job?.progress} max={1} aria-label={t("Processing")} />
      {job && <button type="button" onClick={() => { void service.cancel(project, job.id).catch(e => setError(e.message)); }}>{t("Cancel")}</button>}
    </div>}
    {preview && job?.asset && (job.asset.mimeType.startsWith("audio/") ? <audio controls src={preview} /> :
      job.asset.mimeType.startsWith("image/") ? <img className="vs-media-result" src={preview} alt={t("Processed preview")} /> : <video className="vs-media-result" controls src={preview} />)}
    {!!job?.cues?.length && <ol className="vs-transcript">{job.cues.slice(0, 30).map(c => <li key={c.id}>{c.text}</li>)}</ol>}
    {(error || job?.error) && <p className="vs-error" role="alert">{t(error || job?.error || "")}</p>}
    {job?.status === "cancelled" && <p role="status">{t("Cancelled")}</p>}
    <div className="vs-row">
      <button id={process} className="vs-primary" disabled={!tools || !!unavailable || pending ||
        (operation === "speech" ? !text.trim() || voice === "sample" && !sample : !range)}
        onClick={() => void start()}>{t(job ? "Process again" : "Process")}</button>
      {request && job?.status === "completed" && <button className="vs-primary" onClick={() => onApply(job, request)}>{t("Apply result")}</button>}
    </div>
  </div>;
}

const notAvailable = async () => { throw new Error("The source file is unavailable."); };
export const MediaResolveContext = React.createContext<{ resolve: (asset: AssetRef) => Promise<string> }>({ resolve: notAvailable });

export function Voiceover({ onTake }: { onTake: (file: File, seconds: number) => Promise<void> }) {
  const { t } = useI18n();
  const [recording, setRecording] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [file, setFile] = useState<File>();
  const [seconds, setSeconds] = useState(0);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const current = useRef<{ stream?: MediaStream; recorder?: MediaRecorder; stop?: boolean }>({});
  useEffect(() => () => {
    current.current.stop = true;
    current.current.stream?.getTracks().forEach(track => track.stop());
  }, []);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const start = async () => {
    setError("");
    setFile(undefined);
    setUrl("");
    current.current = {};
    const state = current.current;
    setBusy(true);
    try {
      const stream = state.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (state.stop) { stream.getTracks().forEach(track => track.stop()); return; }
      for (const n of [3, 2, 1]) {
        setCountdown(n);
        await new Promise(resolve => setTimeout(resolve, 1000));
        if (state.stop) return;
      }
      const recorder = state.recorder = new MediaRecorder(stream);
      const began = performance.now();
      const chunks: Blob[] = [];
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        if (state.stop) return;
        setRecording(false);
        setSeconds(Math.max(0.05, (performance.now() - began) / 1000));
        const mime = recorder.mimeType;
        const suffix = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "weba";
        if (chunks.length) setFile(new File(chunks, `Voiceover-${new Date().toISOString().slice(0,19).replace(/[T:]/g,"-")}.${suffix}`, { type: mime }));
      };
      recorder.start();
      setRecording(true);
    } catch (e) {
      state.stream?.getTracks().forEach(track => track.stop());
      if (!state.stop) setError((e as Error).message ?? "Microphone permission denied.");
    } finally {
      if (!state.stop) { setBusy(false); setCountdown(0); }
    }
  };
  return <div className="vs-media-panel">
    <div className="vs-row">
      {recording ? <button className="vs-primary" onClick={() => current.current.recorder?.stop()}>{t("Stop recording")}</button>
        : <button className="vs-primary" disabled={busy} onClick={() => void start()}>{t(file ? "Record again" : "Record")}</button>}
      {countdown > 0 && <output aria-live="polite">{countdown}</output>}
      {recording && <span role="status">{t("Recording…")}</span>}
    </div>
    {file && url && <><audio controls src={url} /><button disabled={busy} onClick={() => {
      setBusy(true);
      void onTake(file, seconds).catch(e => setError(e.message)).finally(() => setBusy(false));
    }}>{t("Insert voiceover")}</button></>}
    {error && <p className="vs-error" role="alert">{t(error)}</p>}
  </div>;
}
