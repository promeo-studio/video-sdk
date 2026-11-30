import { useI18n } from "./i18n.js";
import React, { useEffect, useRef, useState } from "react";
import {
  Upload,
  Plus,
  Video,
  Camera,
  Type,
  Music,
  Captions,
  Image,
  Shapes,
  Sparkles,
  Move,
  Palette,
  LayoutTemplate,
  Settings,
  Search,
  Film,
  ArrowUp,
  ArrowDown,
  Trash2,
  FolderOpen,
  Waves,
  Wand2,
  SlidersHorizontal,
  Blend,
  Mic,
} from "lucide-react";
import {
  projectData,
  scenes,
  children,
  updateNode,
  removeNode,
  clone,
  VIDEO_KINDS,
  type VideoDocument,
  type SegmentData,
  type AssetRef,
} from "@prompthon/video-contracts";
import { templateList, applyTemplate } from "./templates.js";
import { scriptCues, parseSrt } from "./captions.js";
import type { StudioTransport } from "./transport.js";
import { stored, persist } from "./storage.js";
import { AssetPreview } from "./asset-preview.js";
import { localAsset } from "./assets.js";
export const panels = [
  ["media", "Media", FolderOpen],
  ["scenes", "场景", Film],
  ["camera", "拍摄", Camera],
  ["text", "文字", Type],
  ["audio", "音频", Music],
  ["captions", "字幕", Captions],
  ["shapes", "形状", Shapes],
  ["lottie", "Lottie", Sparkles],
  ["zoom", "镜头", Move],
  ["background", "背景", Palette],
  ["transitions", "Transitions", Blend],
  ["effects", "Effects", Wand2],
  ["filters", "Filters", Waves],
  ["adjustments", "Adjustments", SlidersHorizontal],
  ["templates", "模板", LayoutTemplate],
  ["settings", "设置", Settings],
] as const;
export function Library({
  panel,
  document,
  sceneId,
  onScene,
  onEdit,
  onInsert,
  assets,
  onUpload,
  onAsset,
  onPreview,
  onVoiceover,
  soundLibrary,
  onSpeech,
  snap,
  setSnap,
  onHistory,
  transportIdentity,
  transport,
}: {
  panel: string;
  document: VideoDocument;
  sceneId: string;
  onScene: (id: string) => void;
  onEdit: (d: VideoDocument) => void;
  onInsert: (type: SegmentData["type"], patch?: Partial<SegmentData>) => void;
  assets: Array<{ asset: AssetRef; url?: string }>;
  onUpload: (files: FileList | File[]) => Promise<void>;
  onAsset: (asset: AssetRef) => void;
  onPreview: (asset: AssetRef) => void;
  onVoiceover?: () => void;
  soundLibrary?: React.ReactNode;
  onSpeech?: () => void;
  snap: boolean;
  setSnap: (v: boolean) => void;
  onHistory: () => void;
  transportIdentity: string;
  transport?: StudioTransport;
}) {
  const { t: tr } = useI18n();

  const [mediaFilter, setMediaFilter] = useState("all");
  const [sort, setSort] = useState("recent");
  const [query, setQuery] = useState(""),
    [script, setScript] = useState(
      "让想法成为画面。\n和团队一起，把作品做出来。",
    ),
    [camera, setCamera] = useState<MediaStream | null>(null),
    [recording, setRecording] = useState(false),
    [error, setError] = useState(""),
    [templates, setTemplates] = useState<
      Array<{ name: string; document: VideoDocument }>
    >([]),
    video = useRef<HTMLVideoElement>(null),
    recorder = useRef<MediaRecorder | null>(null),
    fileInput = useRef<HTMLInputElement>(null),
    cameraRequest = useRef(0);
  const p = projectData(document.graph),
    scene = scenes(document.graph).find((s) => s.issue.id === sceneId),
    title = panels.find((x) => x[0] === panel)?.[1] ?? panel;
  useEffect(() => {
    if (transport) {
      void transport
        .assets()
        .then(async (response) => {
          const templates = [];
          for (const item of response.items.filter(
            (i) => i.category === "template",
          )) {
            const access = await transport.assetAccess(item.asset),
              response = await fetch(access.url);
            if (!response.ok) throw new Error("Team 模板不可用");
            const document = await response.json();
            templates.push({
              name: item.asset.name.replace(/\.json$/, ""),
              document,
            });
          }
          setTemplates(templates);
        })
        .catch((e) => setError(e.message));
    } else
      void stored<Array<{ name: string; document: VideoDocument }>>(
        `templates:${transportIdentity}`,
      ).then((v) => setTemplates(v ?? []));
  }, [transportIdentity]);
  useEffect(() => {
    if (video.current) video.current.srcObject = camera;
    return () => {
      camera?.getTracks().forEach((t) => t.stop());
    };
  }, [camera]);
  useEffect(() => {
    if (panel !== "camera") {
      cameraRequest.current++;
      camera?.getTracks().forEach((t) => t.stop());
      setCamera(null);
    }
    return () => {
      cameraRequest.current++;
    };
  }, [panel]);
  const uploadAccept =
    panel === "audio"
      ? "audio/*"
      : panel === "image"
        ? "image/*"
        : panel === "lottie"
          ? ".json"
          : panel === "text"
            ? ".woff,.woff2,.ttf,.otf"
            : "video/*,image/*,audio/*,.json,.woff,.woff2,.ttf,.otf";
  const caption = (cues: SegmentData["cues"]) =>
    onInsert("caption", {
      cues,
      name: "字幕",
      durationInFrames: Math.max(...Object.values(cues).map((c) => c.endFrame)),
      x: p.width * 0.08,
      y: p.height * 0.8,
      width: p.width * 0.84,
      height: p.height * 0.15,
      fontSize: Math.round(p.width * 0.034),
      align: "center",
      color: "#ffffff",
    });
  const startCamera = async () => {
    const request = ++cameraRequest.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      if (request !== cameraRequest.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      setCamera(stream);
      setError("");
    } catch (e) {
      if (request === cameraRequest.current) setError((e as Error).message);
    }
  };
  const record = () => {
    if (!camera) return;
    if (recording) {
      recorder.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const mime = [
          "video/webm;codecs=vp8,opus",
          "video/webm",
          "video/mp4",
        ].find((candidate) => MediaRecorder.isTypeSupported(candidate)),
        r = new MediaRecorder(camera, mime ? { mimeType: mime } : undefined),
        chunks: BlobPart[] = [];
      let failed = false;
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onstop = () => {
        if (failed) return;
        const type = (r.mimeType || mime || "video/webm").split(";")[0]!;
        setRecording(false);
        void onUpload([
          new File(
            chunks,
            `Camera-${Date.now()}.${type === "video/mp4" ? "mp4" : "webm"}`,
            { type },
          ),
        ]);
      };
      r.onerror = () => {
        failed = true;
        setError("录制中断，请重新打开摄像头后重试。");
        setRecording(false);
        camera.getTracks().forEach((track) => track.stop());
        setCamera(null);
      };
      r.start();
      recorder.current = r;
      setRecording(true);
    } catch (error) {
      setError((error as Error).message);
      camera.getTracks().forEach((track) => track.stop());
      setCamera(null);
    }
  };
  return (
    <aside className="vs-library">
      <div className="vs-panel-title">
        {tr(title)}

      </div>
      <div className="vs-library-scroll">
        {["media", "audio", "lottie", "text"].includes(panel) && (
          <>
            <input
              type="file"
              multiple
              hidden
              ref={fileInput}
              accept={panel === "media" ? "video/*,audio/*,image/*,.mkv,.avi,.mpg,.mpeg,.mts,.m2ts,.flv,.wmv,.weba,.mov,.webm" : uploadAccept}
              onChange={(e) => {
                if (e.target.files) void onUpload(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              className="vs-upload"
              onClick={() => fileInput.current?.click()}
            >
              <Upload size={18} />
              {panel === "text" ? tr("导入字体") : tr("导入素材")}
              <small>{tr("本地文件 / Team 版本资源")}</small>
            </button>
          </>
        )}
        {panel === "audio" && (onVoiceover || onSpeech) && <div className="vs-row vs-audio-actions">
          {onVoiceover && <button onClick={onVoiceover}><Mic size={15} /> {tr("Record voiceover")}</button>}
          {onSpeech && <button onClick={onSpeech}>{tr("Text to speech")}</button>}
        </div>}
        {panel === "audio" && soundLibrary}
        {["media", "audio", "lottie"].includes(panel) && (
          <>
            <div className="vs-search">
              <Search size={14} />
              <input
                placeholder={tr("搜索素材名称")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="vs-row vs-media-filters">
              {panel === "media" && <select value={mediaFilter} onChange={e => setMediaFilter(e.target.value)} aria-label={tr("Media type")}>
                <option value="all">{tr("All media")}</option><option value="video">{tr("video")}</option>
                <option value="audio">{tr("audio")}</option><option value="image">{tr("image")}</option>
                <option value="generated">{tr("Generated and processed")}</option>
              </select>}
              <select aria-label={tr("Sort assets")} value={sort} onChange={e => setSort(e.target.value)}>
                <option value="recent">{tr("Recent")}</option><option value="name">{tr("Name")}</option><option value="duration">{tr("Duration")}</option>
              </select>
            </div>
            <p className="vs-muted vs-small">{tr("Click to preview. Drag or double-click to insert.")}</p>
            <div className="vs-asset-grid">
              {assets
                .filter(
                  ({ asset: a }) =>
                    a.name.toLowerCase().includes(query.toLowerCase()) &&
                    (panel === "lottie" ? a.mimeType === "application/json" :
                      panel === "audio" ? a.mimeType.startsWith("audio/") :
                      /^(video|audio|image)\//.test(a.mimeType) &&
                      (mediaFilter === "all" || mediaFilter === "generated" && ["speech","processed","voiceover"].includes(a.category ?? "") ||
                        a.mimeType.startsWith(`${mediaFilter}/`))),
                )
                .sort((left, right) => sort === "name" ? left.asset.name.localeCompare(right.asset.name) : sort === "duration" ?
                  (right.asset.durationSeconds ?? 0) - (left.asset.durationSeconds ?? 0) : 0)
                .map(({ asset: a, url }) => (
                  <button
                    className="vs-asset"
                    key={`${a.id}@${a.version}`}
                    title={a.name}
                    draggable
                    onDragStart={e => {
                      e.dataTransfer.setData("application/x-prompthon-asset", `${a.id}@${a.version}`);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => panel === "lottie" ? onAsset(a) : onPreview(a)}
                    onDoubleClick={() => { if (panel !== "lottie") onAsset(a); }}
                    onKeyDown={e => { if (e.key === "Enter" && e.shiftKey) { e.preventDefault(); onAsset(a); } }}
                  >
                    <AssetPreview
                      asset={a}
                      url={url}
                      scope={transportIdentity}
                      resolve={async () =>
                        transport
                          ? (await transport.assetAccess(a)).url
                          : localAsset(a)
                      }
                      fallback={
                        <div className="vs-asset-icon">
                          {panel === "audio" ? (
                            <Music size={27} />
                          ) : panel === "lottie" ? (
                            <Sparkles size={27} />
                          ) : (
                            <Video size={27} />
                          )}
                        </div>
                      }
                    />
                    <span>{a.name}</span>
                    <small>
                      {a.durationSeconds
                        ? `${a.durationSeconds.toFixed(1)}s`
                        : `${Math.round(a.size / 1024)} KB`}{["speech","processed","voiceover"].includes(a.category ?? "") && ` · ${tr(a.category!)}`}
                    </small>
                  </button>
                ))}
            </div>
            {!assets.length && (
              <div className="vs-empty">
                <Upload size={26} />
                <p>{tr("从自己的素材开始")}</p>
                <small>{tr("上传后保留版本，可在场景间重复使用。")}</small>
              </div>
            )}
          </>
        )}
        {panel === "scenes" && (
          <>
            <p className="vs-muted vs-small">
              {" "}
              {tr("场景顺序决定全片时间。转场在右侧属性中设置。")}{" "}
            </p>
            {scenes(document.graph).map((s, index, list) => (
              <div
                key={s.issue.id}
                className={`vs-scene-card ${s.issue.id === sceneId ? "active" : ""}`}
              >
                <button
                  className="vs-scene-card-main"
                  onClick={() => onScene(s.issue.id)}
                >
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <b>{s.data.name}</b>
                  <small>
                    {(s.data.durationInFrames / p.fps).toFixed(1)}
                    {tr("s ·")}{" "}
                    {
                      children(document.graph, s.issue.id, VIDEO_KINDS.layer)
                        .length
                    }{" "}
                    {tr("图层")}{" "}
                  </small>
                </button>
                <div className="vs-row">
                  <button
                    title={tr("上移场景")}
                    disabled={index === 0}
                    onClick={() => {
                      const previous = list[index - 1]!;
                      let next = updateNode(document, s.issue.id, {
                        order: previous.data.order,
                      });
                      next = updateNode(next, previous.issue.id, {
                        order: s.data.order,
                      });
                      onEdit(next);
                    }}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    title={tr("下移场景")}
                    disabled={index === list.length - 1}
                    onClick={() => {
                      const after = list[index + 1]!;
                      let next = updateNode(document, s.issue.id, {
                        order: after.data.order,
                      });
                      next = updateNode(next, after.issue.id, {
                        order: s.data.order,
                      });
                      onEdit(next);
                    }}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    title={tr("删除场景")}
                    disabled={list.length === 1}
                    onClick={() => {
                      let next = removeNode(document, s.issue.id);
                      const last = scenes(next.graph).at(-1);
                      if (last)
                        next = updateNode(next, last.issue.id, {
                          transition: { type: "none", durationInFrames: 0 },
                        });
                      onEdit(next);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </>
        )}
        {panel === "text" && (
          <>
            <button
              className="vs-type-card hero"
              onClick={() => onInsert("text")}
            >
              {" "}
              {tr("添加标题")} <Plus size={18} />
            </button>
            <button
              className="vs-type-card"
              onClick={() =>
                onInsert("text", {
                  text: "把想法说清楚。",
                  fontSize: 56,
                  fontWeight: 400,
                  name: "正文",
                })
              }
            >
              {" "}
              {tr("添加正文")}{" "}
            </button>
            <button
              className="vs-type-card"
              onClick={() =>
                onInsert("text", {
                  text: "100",
                  fontSize: 180,
                  counter: {
                    enabled: true,
                    value: 100,
                    decimals: 0,
                    prefix: "",
                    suffix: "%",
                  },
                  keyframes: {
                    "counter.value": {
                      zero: { id: "zero", frame: 0, value: 0, ease: "out" },
                      end: { id: "end", frame: 90, value: 100, ease: "smooth" },
                    },
                  },
                  name: "数字计数",
                })
              }
            >
              0 → 100 <small>{tr("计数动画")}</small>
            </button>
            <p className="vs-muted vs-small">
              {" "}
              {tr("导入字体后，选中文字再点击字体文件应用。")}{" "}
            </p>
            {assets
              .filter((a) => a.asset.mimeType.startsWith("font/"))
              .map((a) => (
                <button
                  className="vs-list-item"
                  key={a.asset.id}
                  onClick={() => onAsset(a.asset)}
                >
                  {a.asset.name}
                </button>
              ))}
          </>
        )}
        {panel === "camera" && (
          <>
            <div className="vs-camera">
              {camera ? (
                <video ref={video} autoPlay playsInline muted />
              ) : (
                <Camera size={40} />
              )}
            </div>
            <button
              className="vs-primary"
              onClick={camera ? record : startCamera}
            >
              {camera
                ? recording
                  ? tr("停止录制并导入")
                  : tr("开始录制")
                : tr("打开摄像头与麦克风")}
            </button>
            {camera && !recording && (
              <button
                onClick={() => {
                  camera.getTracks().forEach((track) => track.stop());
                  setCamera(null);
                }}
              >
                {" "}
                {tr("关闭摄像头与麦克风")}{" "}
              </button>
            )}
            <p className="vs-muted vs-small">
              {" "}
              {tr("录制保存在当前素材库。浏览器会请求设备权限。")}{" "}
            </p>
          </>
        )}
        {panel === "captions" && (
          <>
            <label>{tr("字幕脚本")}</label>
            <textarea
              aria-label={tr("字幕脚本")}
              rows={7}
              value={script}
              onChange={(e) => setScript(e.target.value)}
            />
            <button
              className="vs-primary"
              onClick={() =>
                caption(
                  scriptCues(
                    script,
                    p.fps,
                    scene?.data.durationInFrames ?? p.fps * 8,
                  ),
                )
              }
            >
              {" "}
              {tr("按脚本生成可编辑字幕")}{" "}
            </button>
            <label className="vs-file-button">
              {" "}
              {tr("导入 SRT / JSON")}{" "}
              <input
                type="file"
                hidden
                accept=".srt,.json"
                onChange={async (e) => {
                  try {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const text = await file.text();
                    const parsed = file.name.endsWith(".srt")
                      ? parseSrt(text, p.fps)
                      : JSON.parse(text);
                    caption(
                      Array.isArray(parsed)
                        ? Object.fromEntries(
                            parsed.map((c) => {
                              const key = c.id ?? crypto.randomUUID();
                              return [key, { ...c, id: key }];
                            }),
                          )
                        : parsed,
                    );
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              />
            </label>
            <p className="vs-muted vs-small">
              {" "}
              {tr("时间以场景局部帧保存，可在属性面板调整逐字高亮。")}{" "}
            </p>
          </>
        )}
        {panel === "shapes" && (
          <div className="vs-shape-grid">
            {(
              ["rectangle", "ellipse", "line", "arc", "particles"] as const
            ).map((shape, i) => (
              <button
                key={shape}
                onClick={() =>
                  onInsert("shape", {
                    shape,
                    name: ["矩形", "圆形", "线条", "圆弧", "粒子"][i],
                    color: [
                      "#ff995e",
                      "#a6cfbc",
                      "#a9b8f2",
                      "#f1d087",
                      "#dec4f5",
                    ][i],
                  })
                }
              >
                <span>{["▰", "●", "━", "◔", "⁙"][i]}</span>
                {["矩形", "圆形", "线条", "圆弧", "粒子"][i]}
              </button>
            ))}
          </div>
        )}
        {panel === "zoom" && (
          <>
            <p className="vs-muted">
              {tr("镜头作用于整个画布，可用关键帧调整幅度。")}
            </p>
            {(["in", "out", "in-out", "shake"] as const).map((type, i) => (
              <button
                className="vs-effect-card"
                key={type}
                onClick={() =>
                  onInsert("zoom", {
                    name: ["推进", "拉远", "呼吸", "震动"][i],
                    zoom: {
                      type,
                      scale: type === "shake" ? 2 : 1.5,
                      x: 50,
                      y: 50,
                    },
                  })
                }
              >
                <span>{["↗", "↙", "↔", "≈"][i]}</span>
                {["推进", "拉远", "呼吸", "震动"][i]}
              </button>
            ))}
          </>
        )}
        {panel === "background" && (
          <>
            <p className="vs-muted vs-small">{tr("工程背景 · 点击应用")}</p>
            <div className="vs-background-grid">
              {[
                "#14161d",
                "#f3eee5",
                "#16332c",
                "#252146",
                "linear-gradient(135deg,#182c3b,#735b73)",
                "linear-gradient(135deg,#f5b78f,#9da8d4)",
                "radial-gradient(circle at 20% 20%,#3b6656,#101617)",
              ].map((background) => (
                <button
                  title={tr(background)}
                  key={background}
                  style={{ background }}
                  onClick={() =>
                    onEdit(
                      updateNode(document, document.graph.rootIssueId, {
                        background,
                      }),
                    )
                  }
                />
              ))}
            </div>
            <label className="vs-field">
              <span>{tr("纯色背景")}</span>
              <input
                type="color"
                onChange={(e) =>
                  onEdit(
                    updateNode(document, document.graph.rootIssueId, {
                      background: e.target.value,
                    }),
                  )
                }
              />
            </label>
            <p className="vs-muted vs-small">
              {" "}
              {tr("图片背景：从图片素材添加后设置为铺满画布。")}{" "}
            </p>
          </>
        )}
        {panel === "templates" && (
          <>
            <p className="vs-muted vs-small">
              {tr("原创、可编辑 · 添加到当前场景")}
            </p>
            {templateList.map((t) => (
              <button
                className="vs-template"
                style={{ "--template-color": t.color } as React.CSSProperties}
                key={t.id}
                onClick={() => onEdit(applyTemplate(document, sceneId, t.id))}
              >
                <div>
                  {t.id === "chart"
                    ? "▂ ▄ ▆ █"
                    : t.id === "logo"
                      ? "P"
                      : t.id === "explain"
                        ? "01  02  03"
                        : "MAKE IT."}
                </div>
                <b>{tr(t.name)}</b>
                <small>{tr(t.category)}</small>
              </button>
            ))}
            <button
              className="vs-list-item"
              onClick={async () => {
                const name = window.prompt(tr("模板名称"), p.name);
                if (!name) return;
                const next = [
                  ...templates,
                  { name, document: clone(document) },
                ];
                if (transport)
                  await transport.upload(
                    new File([JSON.stringify(document)], `${name}.json`, {
                      type: "application/json",
                    }),
                    "template",
                  );
                else await persist(`templates:${transportIdentity}`, next);
                setTemplates(next);
              }}
            >
              {" "}
              {tr("保存当前工程为模板")}{" "}
            </button>
            {templates.map((t, i) => (
              <button
                className="vs-list-item"
                key={i}
                onClick={() =>
                  onEdit({
                    ...clone(t.document),
                    projectId: document.projectId,
                    teamId: document.teamId,
                    graph: {
                      ...clone(t.document.graph),
                      applicationId: document.graph.applicationId,
                      rootIssueId: document.graph.rootIssueId,
                      issues: clone(t.document.graph.issues).map((n) =>
                        n.id === t.document.graph.rootIssueId
                          ? {
                              ...n,
                              id: document.graph.rootIssueId,
                              path: document.graph.rootIssueId,
                            }
                          : n,
                      ),
                      edges: clone(t.document.graph.edges).map((e) => ({
                        ...e,
                        dependentId:
                          e.dependentId === t.document.graph.rootIssueId
                            ? document.graph.rootIssueId
                            : e.dependentId,
                      })),
                    },
                  })
                }
              >
                {t.name}
              </button>
            ))}
          </>
        )}
        {panel === "settings" && (
          <>
            <label className="vs-check">
              <input
                type="checkbox"
                checked={snap}
                onChange={(e) => setSnap(e.target.checked)}
              />{" "}
              {tr("时间轴吸附")}{" "}
            </label>
            <button className="vs-list-item" onClick={onHistory}>
              {" "}
              {tr("查看修订历史")}{" "}
            </button>
            <details open>
              <summary>{tr("快捷键")}</summary>
              <div className="vs-shortcuts">
                {[
                  ["空格", "播放 / 暂停"],
                  ["S", "拆分片段"],
                  ["⌘ D", "复制"],
                  ["Delete", "删除"],
                  ["⌘ Z", "撤销"],
                  ["⌘ ⇧ Z", "恢复"],
                  ["← / →", "前后移动一帧"],
                  ["Esc", "取消选择"],
                ].map(([a, b]) => (
                  <div key={a}>
                    <kbd>{a}</kbd>
                    <span>{b}</span>
                  </div>
                ))}
              </div>
            </details>
          </>
        )}
        {error && (
          <p role="alert" className="vs-error">
            {tr(error)}
          </p>
        )}
      </div>
    </aside>
  );
}
