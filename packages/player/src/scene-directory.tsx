"use client";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { requiresLogin, type ScenePlacement } from "@prompthon/promeo-contracts";
import { PlayerIcon } from "./player-icons.js";
import { blockTitle } from "./scene-sheet.js";
import { completion, initialProgress, scenePercent, type SceneProgress } from "./scene-progress.js";

export interface ParentLevel {
  name: string;
  scene: ScenePlacement;
  state: SceneProgress;
  blockId: string;
  returnTo: () => void;
}

export interface DirectoryState {
  id: string;
  visible: boolean;
  width?: number;
  resize: (width?: number) => void;
  toggle: () => void;
  close: () => void;
}

// Keep the chosen width across scenes, but leave room for the lesson in smaller windows.
export function directorySize(available: number, preferred?: number) {
  const min = 180;
  const max = Math.max(min, Math.floor(available / 2));
  const defaultWidth = Math.max(216, Math.min(310, Math.round(available * 0.23)));
  const width = Math.max(min, Math.min(max, Math.round(preferred ?? defaultWidth)));
  return { min, max, width };
}

/** Explain the first unmet prerequisite, never the contents of a protected future Sheet. */
export function SceneLockNotice({
  scene,
  progress,
  locale,
  loginRequired,
  current,
}: {
  scene: ScenePlacement;
  progress?: SceneProgress;
  locale: string;
  loginRequired: boolean;
  current: boolean;
}) {
  const zh = /^zh/i.test(locale);
  const title = scene.data.name || scene.issue.title;
  const reasons: string[] = [];
  if (loginRequired) {
    reasons.push(zh ? "请先登录，再完成本节内容。" : "Sign in to complete this scene.");
  } else if (!current && requiresLogin(scene.data)) {
    reasons.push(zh ? "请先打开这一节，登录后完成页面内容。" : "Open this scene and sign in to complete it.");
  } else {
    const { mediaReady, pending } = completion(scene.data, scene.hasVideo, progress ?? initialProgress());
    if (!mediaReady) reasons.push(zh ? "播完本节视频" : "Finish watching the video");
    for (const block of pending) {
      let name = blockTitle(block, locale).trim();
      if (!name) {
        const number = scene.data.sheet!.blocks.indexOf(block) + 1;
        name = zh ? `第 ${number} 项` : `Item ${number}`;
      }
      if (block.prototypeId === "promeo") {
        reasons.push(
          zh
            ? `打开「${name}」，完成后点“完成并返回”`
            : `Open “${name}” and select “Finish & return” at the end`,
        );
      } else {
        const action = block.preset.question ? "回答" : "填写";
        reasons.push(zh ? `${action}「${name}」` : `Answer “${name}”`);
      }
    }
    if (reasons.length === 0)
      reasons.push(zh ? "进入这一节，点击“下一页”继续。" : "Open this scene and choose Next.");
  }
  return (
    <>
      <strong>{zh ? `请先完成「${title}」` : `Complete “${title}” first`}</strong>
      <ul>
        {reasons.map((reason, i) => (
          <li key={i}>{reason}</li>
        ))}
      </ul>
    </>
  );
}

export function SceneDirectory({
  directory,
  locale,
  loginRequired = false,
  parents,
  name,
  ordered,
  states,
  index,
  limit,
  busy,
  select,
}: {
  directory: DirectoryState;
  locale: string;
  loginRequired?: boolean;
  parents: ParentLevel[];
  name: string;
  ordered: ScenePlacement[];
  states: (SceneProgress | undefined)[];
  index: number;
  limit: number;
  busy?: boolean;
  select: (index: number) => void;
}) {
  const zh = /^zh/i.test(locale);
  const current = useRef<HTMLButtonElement>(null);
  const dock = useRef<HTMLElement>(null);
  const dragOrigin = useRef(0);
  const [available, setAvailable] = useState(0);
  useLayoutEffect(() => {
    const workspace = dock.current?.parentElement;
    if (!workspace) return;
    const measure = () => setAvailable(workspace.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(workspace);
    return () => observer.disconnect();
  }, [directory.visible]);
  const [explaining, explain] = useState<number | null>(null);
  const notice = useRef<HTMLDivElement>(null);
  const noticeId = directory.id + "-locked";
  useEffect(() => {
    if (!directory.visible || (explaining !== null && explaining <= limit)) explain(null);
    else notice.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [directory.visible, explaining, limit]);
  useEffect(() => {
    if (directory.visible) current.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [directory.visible, index]);
  if (!directory.visible) return null;
  const { min, max, width } = directorySize(available, directory.width);
  const resize = (next: number) => directory.resize(directorySize(available, next).width);
  const label = zh ? "场景目录" : "Scenes";
  const hint = zh ? "已锁定，点击查看解锁条件" : "Locked. Show requirements";
  return (
    <aside
      ref={dock}
      id={directory.id}
      className="pr-directory"
      style={available ? ({ "--directory-width": width + "px" } as React.CSSProperties) : undefined}
      aria-label={label}
      data-promeo-page-directory=""
      data-pinned=""
    >
      <span
        className="pr-divider pr-directory-divider"
        role="separator"
        tabIndex={0}
        aria-label={zh ? "调整目录宽度" : "Resize directory"}
        title={zh ? "拖动调整目录宽度，双击恢复默认" : "Drag to resize the directory, double-click to reset"}
        aria-orientation="vertical"
        aria-controls={directory.id}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={width}
        aria-valuetext={zh ? width + " 像素" : width + " pixels"}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          dragOrigin.current = width + e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(dragOrigin.current - e.clientX);
        }}
        onDoubleClick={() => directory.resize()}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") resize(width + 16);
          else if (e.key === "ArrowRight") resize(width - 16);
          else if (e.key === "Home") resize(min);
          else if (e.key === "End") resize(max);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      />
      <header>
        <strong>{label}</strong>
        <button onClick={directory.close} aria-label={zh ? "关闭目录" : "Close directory"}>
          <PlayerIcon name="close" size={17} />
        </button>
      </header>
      <div>
        {parents.map(({ name, scene, state, returnTo }, i) => (
          <button key={i} className="pr-ancestor" onClick={returnTo} title={name}>
            <PlayerIcon name="left" size={16} />
            <span>
              {name} / {scene.data.name}
            </span>
            <small>{scenePercent(scene, state)}%</small>
          </button>
        ))}
        {parents.length > 0 && <h3>{name}</h3>}
        <ol>
          {ordered.map((item, i) => {
            const locked = i > limit;
            const expanded = locked && explaining === i;
            const percent = scenePercent(item, states[i]);
            const title = item.data.name || item.issue.title;
            return (
              <li key={item.issue.id}>
                <button
                  ref={i === index ? current : undefined}
                  aria-current={i === index ? "page" : undefined}
                  type="button"
                  disabled={busy}
                  data-locked={locked}
                  aria-expanded={locked ? expanded : undefined}
                  aria-controls={expanded ? noticeId : undefined}
                  title={locked ? hint : title}
                  onClick={() => (locked ? explain(expanded ? null : i) : select(i))}
                >
                  <span>{locked ? <PlayerIcon name="lock" size={16} /> : String(i + 1).padStart(2, "0")}</span>
                  <span>{title}</span>
                  <small>{percent}%</small>
                  <i aria-hidden="true">
                    <i style={{ width: percent + "%" }} />
                  </i>
                </button>
                {expanded && (
                  <div role="alert" className="pr-lock-notice" ref={notice} id={noticeId}>
                    <SceneLockNotice
                      scene={ordered[limit]!}
                      progress={states[limit]}
                      locale={locale}
                      loginRequired={loginRequired}
                      current={limit === index}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </aside>
  );
}
