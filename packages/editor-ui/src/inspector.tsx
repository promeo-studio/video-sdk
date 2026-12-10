import { useI18n } from "./i18n.js";
import React, { useState, useEffect } from "react";
import {
  nodeData,
  defaultSegment,
  studioClip,
  updateNode,
  projectData,
  segments,
  type VideoDocument,
  type SegmentData,
  type SceneData,
} from "@prompthon/promeo-contracts";
import { CueEditor } from "./cue-editor.js";
import { addKeyframe, patchSegments, detachAudio } from "./commands.js";
export function Inspector({
  document,
  selected,
  onEdit,
  frame,
  sceneId,
  advancedPanel,
  curve,
}: {
  document: VideoDocument;
  selected: string[];
  onEdit: (d: VideoDocument) => void;
  frame: number;
  sceneId: string;
  advancedPanel?: React.ReactNode;
  curve?: React.ReactNode;
}) {
  const { t: tr } = useI18n();

  const [custom, setCustom] = useState(""),
    [customError, setCustomError] = useState("");
  const [tab, setTab] = useState("属性"),
    [property, setProperty] = useState("x"),
    [ease, setEase] = useState<SegmentData["enter"]["ease"]>("smooth"),
    item = document.graph.issues.find((i) => i.id === selected[0]),
    d = item ? nodeData<SegmentData>(item) : null,
    placement = segments(document.graph).find((s) => s.issue.id === item?.id),
    scene = document.graph.issues.find((i) => i.id === sceneId),
    s = scene ? nodeData<SceneData>(scene) : null,
    p = projectData(document.graph);
  const patch = (v: Partial<SegmentData>) =>
    onEdit(patchSegments(document, selected, v));
  useEffect(() => {
    setCustom(JSON.stringify(d?.props ?? {}, null, 2));
    setCustomError("");
  }, [item?.id, JSON.stringify(d?.props)]);
  const selectedData = segments(document.graph).filter(clip => selected.includes(clip.issue.id));
  const number = (
    label: string,
    key: keyof SegmentData,
    step = 1,
    min = -100000,
    max = 100000,
  ) => {
    const mixed = selectedData.some(clip => clip.data[key] !== d?.[key]);
    const disabled = selectedData.some(clip => clip.layerData.locked) || key === "speed" && !!d && !!studioClip(d).media;
    const value = Number(d?.[key] ?? 0);
    const set = (v: number) => patch({ [key]: Math.min(max, Math.max(min, v)) });
    const supported = ["x","y","width","height","rotation","opacity","fontSize","letterSpacing","blur","brightness","contrast","saturation",
      "grayscale","hue","progress","volume","borderRadius","borderWidth","shadow"].includes(key);
    return <div className="vs-row vs-value-field" key={key}>
      <label className="vs-field"><span title={tr("Double-click to reset")} onDoubleClick={() => {
        const fallback = Number(defaultSegment(d?.type ?? "video", p.fps)[key]);
        if (!disabled && Number.isFinite(fallback)) set(fallback);
      }}>{tr(label)}</span>
        <input aria-label={tr(label)} type="number" step={step} min={min} max={max}
          placeholder={mixed ? tr("Mixed") : undefined} disabled={disabled}
          value={mixed ? "" : value} onChange={e => { if (e.target.value) set(Number(e.target.value)); }} />
      </label>
      {supported && placement && selected.length === 1 && <button type="button" disabled={disabled}
        title={tr("Add keyframe")} aria-label={tr("Add keyframe") + " " + tr(label)} onClick={() => {
          const local = Math.max(0, Math.min(placement.data.durationInFrames - 1, frame - placement.startFrame));
          onEdit(addKeyframe(document, placement.issue.id, key, local));
        }}>◇</button>}
    </div>;
  };
  const select = (label: string, key: keyof SegmentData, options: string[]) => (
    <label className="vs-field">
      <span>{tr(label)}</span>
      <select
        aria-label={tr(label)}
        value={String(d?.[key])}
        onChange={(e) => patch({ [key]: e.target.value })}
      >
        {options.map((v) => (
          <option key={v} value={v}>
            {tr(v)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <aside className="vs-inspector">
      <div className="vs-panel-title">
        {d ? d.name : tr("工程与场景")}
        <span className="vs-muted">
          {selected.length > 1
            ? tr("Selected: {count}", { count: selected.length })
            : tr(d?.type ?? "设置")}
        </span>
      </div>
      {d ? (
        <>
          <div className="vs-tabs">
            {["属性", "动画", "关键帧", ...(advancedPanel ? ["Advanced"] : [])].map((t) => (
              <button
                key={t}
                className={t === tab ? "active" : ""}
                onClick={() => setTab(t)}
              >
                {tr(t)}
              </button>
            ))}
          </div>
          <div className="vs-inspector-scroll">
            {tab === "Advanced" && advancedPanel}
            {tab === "关键帧" && curve}
            {tab === "属性" ? (
              <>
                <label className="vs-field">
                  <span>{tr("名称")}</span>
                  <input
                    value={d.name}
                    onChange={(e) => patch({ name: e.target.value })}
                  />
                </label>
                <div className="vs-two">
                  {number("起始帧", "startFrame", 1, 0)}
                  {number("持续帧", "durationInFrames", 1, 1)}
                </div>
                <details open>
                  <summary>{tr("变换与对齐")}</summary>
                  <div className="vs-two">
                    {number("X", "x")}
                    {number("Y", "y")}
                    {number("宽度", "width", 1, 1)}
                    {number("高度", "height", 1, 1)}
                    {number("旋转 °", "rotation")}
                    {number("透明度", "opacity", 0.05, 0, 1)}
                  </div>
                  <div className="vs-row">
                    {["左", "水平居中", "右", "顶部", "垂直居中", "底部"].map(
                      (a, i) => (
                        <button
                          key={a}
                          onClick={() =>
                            patch(
                              i < 3
                                ? {
                                    x:
                                      i === 0
                                        ? 0
                                        : i === 1
                                          ? (p.width - d.width) / 2
                                          : p.width - d.width,
                                  }
                                : {
                                    y:
                                      i === 3
                                        ? 0
                                        : i === 4
                                          ? (p.height - d.height) / 2
                                          : p.height - d.height,
                                  },
                            )
                          }
                        >
                          {tr(a)}
                        </button>
                      ),
                    )}
                  </div>
                </details>
                {["text", "caption"].includes(d.type) && (
                  <details open>
                    <summary>{tr("文字与字幕")}</summary>
                    {d.type === "text" && (
                      <textarea
                        aria-label={tr("文字内容")}
                        value={d.text}
                        rows={3}
                        onChange={(e) => patch({ text: e.target.value })}
                      />
                    )}
                    <label className="vs-field">
                      <span>{tr("字体")}</span>
                      <input
                        value={d.fontFamily}
                        onChange={(e) => patch({ fontFamily: e.target.value })}
                      />
                    </label>
                    <div className="vs-two">
                      {number("字号", "fontSize", 1, 1)}
                      {number("字重", "fontWeight", 100, 100, 900)}
                      {number("行高", "lineHeight", 0.1, 0.5, 4)}
                      {number("字距", "letterSpacing", 1, -50, 200)}
                    </div>
                    {select("对齐", "align", ["left", "center", "right"])}
                    <div className="vs-row">
                      <button
                        className={d.italic ? "active" : ""}
                        onClick={() => patch({ italic: !d.italic })}
                      >
                        {" "}
                        {tr("斜体")}{" "}
                      </button>
                      <button
                        className={d.underline ? "active" : ""}
                        onClick={() => patch({ underline: !d.underline })}
                      >
                        {" "}
                        {tr("下划线")}{" "}
                      </button>
                    </div>
                    {d.type === "caption" &&
                      select("逐字高亮", "captionStyle", [
                        "plain",
                        "highlight",
                        "pill",
                      ])}
                  </details>
                )}
                {d.type === "caption" && (
                  <CueEditor data={d} onChange={patch} />
                )}
                {d.type === "custom" && (
                  <details open>
                    <summary>
                      {" "}
                      {tr("渲染扩展参数 ·")} {d.renderer.id}@
                      {d.renderer.version}
                    </summary>
                    <textarea
                      aria-label={tr("渲染扩展参数")}
                      rows={15}
                      value={custom}
                      onChange={(e) => setCustom(e.target.value)}
                    />
                    <button
                      onClick={() => {
                        try {
                          patch({ props: JSON.parse(custom) });
                          setCustomError("");
                        } catch (e) {
                          setCustomError((e as Error).message);
                        }
                      }}
                    >
                      {" "}
                      {tr("应用参数")}{" "}
                    </button>
                    {customError && (
                      <p className="vs-error">{tr(customError)}</p>
                    )}
                  </details>
                )}
                <details open>
                  <summary>{tr("外观与特效")}</summary>
                  <label className="vs-field">
                    <span>{tr("颜色")}</span>
                    <input
                      type="color"
                      value={
                        /^#[a-f\d]{6}$/i.test(d.color) ? d.color : "#ffffff"
                      }
                      onChange={(e) => patch({ color: e.target.value })}
                    />
                  </label>
                  <label className="vs-field">
                    <span>{tr("背景")}</span>
                    <input
                      value={d.background}
                      onChange={(e) => patch({ background: e.target.value })}
                    />
                  </label>
                  <div className="vs-two">
                    {number("圆角", "borderRadius", 1, 0)}
                    {number("描边", "borderWidth", 1, 0)}
                    {number("阴影", "shadow", 1, 0)}
                    {number("模糊", "blur", 1, 0)}
                    {number("亮度", "brightness", 1, 0, 300)}
                    {number("对比度", "contrast", 1, 0, 300)}
                    {number("饱和度", "saturation", 1, 0, 300)}
                    {number("灰度", "grayscale", 1, 0, 100)}
                    {number("色相", "hue")}
                    {number("文字描边", "textStroke", 1, 0, 30)}
                  </div>
                  <label className="vs-field">
                    <span>{tr("描边颜色")}</span>
                    <input
                      value={d.borderColor}
                      onChange={(e) =>
                        patch({
                          borderColor: e.target.value,
                          textStrokeColor: e.target.value,
                        })
                      }
                    />
                  </label>
                  {select("适配", "fit", ["contain", "cover", "fill"])}
                  <label className="vs-field">
                    <span>{tr("蒙版")}</span>
                    <select
                      value={d.mask.type}
                      onChange={(e) =>
                        patch({
                          mask: { ...d.mask, type: e.target.value as any },
                        })
                      }
                    >
                      {["none", "circle", "inset"].map((v) => (
                        <option key={v} value={v}>
                          {tr(v)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="vs-field">
                    <span>{tr("蒙版半径")}</span>
                    <input
                      type="number"
                      value={d.mask.radius}
                      onChange={(e) =>
                        patch({
                          mask: { ...d.mask, radius: Number(e.target.value) },
                        })
                      }
                    />
                  </label>
                  <div className="vs-two">
                    {(["top", "right", "bottom", "left"] as const).map((k) => (
                      <label className="vs-field" key={k}>
                        <span>
                          {tr("裁剪")} {tr(k)}%
                        </span>
                        <input
                          type="number"
                          min="0"
                          max="99"
                          value={d.crop[k]}
                          onChange={(e) =>
                            patch({
                              crop: { ...d.crop, [k]: Number(e.target.value) },
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                </details>
                {["video", "audio", "lottie"].includes(d.type) && (
                  <details open>
                    <summary>{tr("播放与声音")}</summary>
                    <div className="vs-two">
                      {number("素材起点 (s)", "sourceStartSeconds", 0.1, 0)}
                      {number("播放速度", "speed", 0.1, 0.1, 16)}
                      {number("音量", "volume", 0.1, 0, 8)}
                      {number(
                        "淡入帧",
                        "fadeInFrames",
                        1,
                        0,
                        d.durationInFrames,
                      )}
                      {number(
                        "淡出帧",
                        "fadeOutFrames",
                        1,
                        0,
                        d.durationInFrames,
                      )}
                    </div>
                    <div className="vs-row">
                      <button
                        className={d.freeze ? "active" : ""}
                        onClick={() =>
                          patch({
                            freeze: !d.freeze,
                            ...(!d.freeze
                              ? {
                                  sourceStartSeconds:
                                    d.sourceStartSeconds +
                                    (Math.max(
                                      0,
                                      frame - (placement?.startFrame ?? 0),
                                    ) /
                                      p.fps) *
                                      d.speed,
                                }
                              : {}),
                          })
                        }
                      >
                        {" "}
                        {tr("冻结帧")}{" "}
                      </button>
                      <button
                        className={d.loop ? "active" : ""}
                        onClick={() => patch({ loop: !d.loop })}
                      >
                        {" "}
                        {tr("循环")}{" "}
                      </button>
                      {d.type === "video" && (
                        <button
                          onClick={() =>
                            onEdit(detachAudio(document, item!.id))
                          }
                        >
                          {" "}
                          {tr("分离音轨")}{" "}
                        </button>
                      )}
                    </div>
                  </details>
                )}
                {d.type === "shape" && (
                  <>
                    {select("形状", "shape", [
                      "rectangle",
                      "ellipse",
                      "line",
                      "arc",
                      "particles",
                    ])}
                    <div className="vs-two">
                      {number("描线宽度", "strokeWidth", 1, 0)}
                      {number("绘制进度 %", "progress", 1, 0, 100)}
                    </div>
                  </>
                )}
                {d.type === "zoom" && (
                  <>
                    <label className="vs-field">
                      <span>{tr("镜头动作")}</span>
                      <select
                        value={d.zoom.type}
                        onChange={(e) =>
                          patch({
                            zoom: { ...d.zoom, type: e.target.value as any },
                          })
                        }
                      >
                        {["in", "out", "in-out", "shake"].map((v) => (
                          <option key={v} value={v}>
                            {tr(v)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="vs-field">
                      <span>{tr("镜头幅度")}</span>
                      <input
                        type="number"
                        step=".1"
                        value={d.zoom.scale}
                        onChange={(e) =>
                          patch({
                            zoom: { ...d.zoom, scale: Number(e.target.value) },
                          })
                        }
                      />
                    </label>
                  </>
                )}
                {d.type === "text" && (
                  <details>
                    <summary>{tr("计数动画")}</summary>
                    <button
                      className={d.counter.enabled ? "active" : ""}
                      onClick={() =>
                        patch({
                          counter: {
                            ...d.counter,
                            enabled: !d.counter.enabled,
                          },
                        })
                      }
                    >
                      {" "}
                      {tr("启用数字计数")}{" "}
                    </button>
                    {(["value", "decimals", "prefix", "suffix"] as const).map(
                      (k) => (
                        <label className="vs-field" key={k}>
                          <span>{tr(k)}</span>
                          <input
                            value={d.counter[k]}
                            type={
                              k === "value" || k === "decimals"
                                ? "number"
                                : "text"
                            }
                            onChange={(e) =>
                              patch({
                                counter: {
                                  ...d.counter,
                                  [k]:
                                    k === "value"
                                      ? Number(e.target.value)
                                      : k === "decimals"
                                        ? Math.max(
                                            0,
                                            Math.min(
                                              6,
                                              Math.round(
                                                Number(e.target.value),
                                              ),
                                            ),
                                          )
                                        : e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      ),
                    )}
                  </details>
                )}
              </>
            ) : tab === "动画" ? (
              <>
                {(["enter", "exit"] as const).map((key) => (
                  <details open key={key}>
                    <summary>
                      {key === "enter" ? tr("入场") : tr("出场")}
                    </summary>
                    <label className="vs-field">
                      <span>{tr("类型")}</span>
                      <select
                        value={d[key].type}
                        onChange={(e) =>
                          patch({ [key]: { ...d[key], type: e.target.value } })
                        }
                      >
                        {[
                          "none",
                          "fade",
                          "slide-up",
                          "slide-left",
                          "scale",
                          "bounce",
                          "wipe",
                          "rotate",
                        ].map((v) => (
                          <option key={v} value={v}>
                            {tr(v)}
                          </option>
                        ))}
                      </select>
                    </label>
                    {(["durationInFrames", "delayInFrames"] as const).map(
                      (k) => (
                        <label className="vs-field" key={k}>
                          <span>
                            {k === "durationInFrames"
                              ? tr("持续帧")
                              : tr("延迟帧")}
                          </span>
                          <input
                            type="number"
                            min="0"
                            value={d[key][k]}
                            onChange={(e) =>
                              patch({
                                [key]: {
                                  ...d[key],
                                  [k]: Math.max(
                                    0,
                                    Math.round(Number(e.target.value)),
                                  ),
                                },
                              })
                            }
                          />
                        </label>
                      ),
                    )}
                    <label className="vs-field">
                      <span>{tr("缓动")}</span>
                      <select
                        value={d[key].ease}
                        onChange={(e) =>
                          patch({ [key]: { ...d[key], ease: e.target.value } })
                        }
                      >
                        {[
                          "linear",
                          "smooth",
                          "out",
                          "in",
                          "back",
                          "spring",
                          "hold",
                          "whip",
                        ].map((v) => (
                          <option key={v} value={v}>
                            {tr(v)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </details>
                ))}
              </>
            ) : (
              <>
                <p className="vs-muted">
                  {" "}
                  {tr(
                    "在当前播放位置添加关键帧。每个关键帧拥有稳定 ID，可与他人并发编辑。",
                  )}{" "}
                </p>
                <select
                  aria-label={tr("关键帧属性")}
                  value={property}
                  onChange={(e) => setProperty(e.target.value)}
                >
                  {[
                    "x",
                    "y",
                    "width",
                    "height",
                    "rotation",
                    "opacity",
                    "fontSize",
                    "color",
                    "blur",
                    "brightness",
                    "progress",
                    "counter.value",
                    "zoom.scale",
                    "mask.radius",
                  ].map((v) => (
                    <option key={v} value={v}>
                      {tr(v)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={tr("关键帧缓动")}
                  value={ease}
                  onChange={(e) => setEase(e.target.value as any)}
                >
                  {[
                    "linear",
                    "smooth",
                    "out",
                    "in",
                    "back",
                    "spring",
                    "hold",
                    "whip",
                  ].map((v) => (
                    <option key={v} value={v}>
                      {tr(v)}
                    </option>
                  ))}
                </select>
                <button
                  className="vs-primary"
                  onClick={() =>
                    onEdit(
                      addKeyframe(
                        document,
                        item!.id,
                        property,
                        Math.max(0, frame - (placement?.startFrame ?? 0)),
                        ease,
                      ),
                    )
                  }
                >
                  {" "}
                  {tr("◆ 添加 / 更新关键帧")}{" "}
                </button>
                {Object.entries(d.keyframes).map(([key, keys]) => (
                  <details open key={key}>
                    <summary>{key}</summary>
                    {Object.values(keys)
                      .sort((a, b) => a.frame - b.frame)
                      .map((k) => (
                        <div className="vs-key-row" key={k.id}>
                          <input
                            aria-label={tr("关键帧时间")}
                            type="number"
                            value={k.frame}
                            onChange={(e) =>
                              patch({
                                keyframes: {
                                  ...d.keyframes,
                                  [key]: {
                                    ...keys,
                                    [k.id]: {
                                      ...k,
                                      frame: Number(e.target.value),
                                    },
                                  },
                                },
                              })
                            }
                          />
                          <input
                            aria-label={tr("关键帧值")}
                            value={k.value}
                            onChange={(e) =>
                              patch({
                                keyframes: {
                                  ...d.keyframes,
                                  [key]: {
                                    ...keys,
                                    [k.id]: {
                                      ...k,
                                      value:
                                        typeof k.value === "number"
                                          ? Number(e.target.value)
                                          : e.target.value,
                                    },
                                  },
                                },
                              })
                            }
                          />
                          <button
                            onClick={() => {
                              const next = { ...keys };
                              delete next[k.id];
                              patch({
                                keyframes: { ...d.keyframes, [key]: next },
                              });
                            }}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                  </details>
                ))}
              </>
            )}
          </div>
        </>
      ) : (
        <div className="vs-inspector-scroll">
          <p className="vs-muted">{tr("选择画布或时间轴中的片段来编辑。")}</p>
          <details open>
            <summary>{tr("工程设置")}</summary>
            <label className="vs-field">
              <span>{tr("名称")}</span>
              <input
                value={p.name}
                onChange={(e) =>
                  onEdit(
                    updateNode(document, document.graph.rootIssueId, {
                      name: e.target.value,
                    }),
                  )
                }
              />
            </label>
            <div className="vs-row">
              {[
                ["16:9", 1920, 1080],
                ["9:16", 1080, 1920],
                ["1:1", 1080, 1080],
              ].map(([label, width, height]) => (
                <button
                  key={label}
                  onClick={() =>
                    onEdit(
                      updateNode(document, document.graph.rootIssueId, {
                        width,
                        height,
                      }),
                    )
                  }
                >
                  {tr(label)}
                </button>
              ))}
            </div>
            {(["width", "height", "fps"] as const).map((k) => (
              <label className="vs-field" key={k}>
                <span>{tr(k)}</span>
                <input
                  type="number"
                  value={p[k]}
                  onChange={(e) =>
                    onEdit(
                      updateNode(document, document.graph.rootIssueId, {
                        [k]: Number(e.target.value),
                      }),
                    )
                  }
                />
              </label>
            ))}
            <label className="vs-field">
              <span>{tr("背景")}</span>
              <input
                value={p.background}
                onChange={(e) =>
                  onEdit(
                    updateNode(document, document.graph.rootIssueId, {
                      background: e.target.value,
                    }),
                  )
                }
              />
            </label>
          </details>
          {s && (
            <details open>
              <summary>{tr("当前场景")}</summary>
              <label className="vs-field">
                <span>{tr("名称")}</span>
                <input
                  value={s.name}
                  onChange={(e) =>
                    onEdit(
                      updateNode(document, scene!.id, { name: e.target.value }),
                    )
                  }
                />
              </label>
              <label className="vs-field">
                <span>{tr("场景帧数")}</span>
                <input
                  type="number"
                  value={s.durationInFrames}
                  onChange={(e) =>
                    onEdit(
                      updateNode(document, scene!.id, {
                        durationInFrames: Number(e.target.value),
                      }),
                    )
                  }
                />
              </label>
              <label className="vs-field">
                <span>{tr("转场")}</span>
                <select
                  value={s.transition.type}
                  onChange={(e) =>
                    onEdit(
                      updateNode(document, scene!.id, {
                        transition: {
                          ...s.transition,
                          type: e.target.value,
                          durationInFrames:
                            e.target.value === "none"
                              ? 0
                              : Math.min(20, s.durationInFrames - 1),
                        },
                      }),
                    )
                  }
                >
                  {[
                    "none",
                    "fade",
                    "slide",
                    "wipe",
                    "iris",
                    "flip",
                    "zoom",
                    "blur",
                  ].map((v) => (
                    <option key={v} value={v}>
                      {tr(v)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="vs-field">
                <span>{tr("重叠帧")}</span>
                <input
                  type="number"
                  value={s.transition.durationInFrames}
                  onChange={(e) =>
                    onEdit(
                      updateNode(document, scene!.id, {
                        transition: {
                          ...s.transition,
                          durationInFrames: Number(e.target.value),
                        },
                      }),
                    )
                  }
                />
              </label>
            </details>
          )}
        </div>
      )}
    </aside>
  );
}
