"use client";
import React, { forwardRef, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  blockAsset, captureDefinitions,
  MAX_PROJECT_LEVELS,
  parseDocument,
  projectData,
  requiresLogin,
  scenes,
  type AssetRef,
  type PanelLayout,
  type ScenePlacement,
  type SheetBlock,
} from "@prompthon/promeo-contracts";
import { VideoPlayer, type PlayerRef } from "@prompthon/promeo-renderer/player";
import type { VideoPlayerProps } from "./archive-player.js";
import { useVideoArchive } from "./use-video-archive.js";
import {
  communitySceneHost,
  captureSnapshot,
  completion, requiresCorrectCapture, masteryGrade, checkMasteryAnswers,
  initialProgress,
  reachablePage,
  type SceneHost,
  type SceneProgress,
} from "./scene-progress.js";
import { blockTitle, SheetPanel, type SheetBlockProps } from "./scene-sheet.js";
import { SheetDock } from "./scene-dock.js";
import { SceneLogin, useSceneLogin } from "./scene-login.js";
import { SceneDirectory, type ParentLevel, type DirectoryState } from "./scene-directory.js";
import { sceneResumeMetadata, saveSceneProgress, restoreSceneProgress } from "./scene-resume.js";
import { playbackRevision, usePlaybackProgress } from "./use-playback-progress.js";
import type { PlaybackPageProgress, PlaybackProgress, PlaybackProgressOptions } from "./progress.js";
import { SceneBar, SceneVideoBar } from "./scene-media.js";
import { PageDwell } from "./page-dwell.js";
import { PlayerIcon } from "./player-icons.js";
import { controlsStyle } from "./controls-style.js";
import { AnswerReview, CaptureNotice, finishReviews, useCaptureSession, type CaptureSession } from "./capture-session.js";
import { sceneStyle } from "./scene-style.js";

export interface SceneOptions extends PlaybackProgressOptions {
  sceneHost?: SceneHost;
  renderBlock?: (props: SheetBlockProps) => React.ReactNode;
  onComplete?: () => void;
  tools?: React.ReactNode;
}

type SceneResume = {
  cursor: string[];
  completed: boolean;
  pages: Map<string, () => PlaybackPageProgress | undefined>;
  restored?: PlaybackProgress;
  interacted: boolean;
};
interface LevelProps {
  resume: SceneResume;
  saveProgress(immediate?: boolean): void;
  input: VideoPlayerProps;
  options: SceneOptions;
  host: SceneHost;
  capture: CaptureSession;
  instancePath: string[];
  session: ReturnType<typeof useSceneLogin>;
  parents: ParentLevel[];
  directory: DirectoryState;
  ids: string[];
  path: string[];
  back?: (finished: boolean) => void;
  fullscreen?: () => void;
  full: boolean;
  attach: (player: PlayerRef | null) => void;
  dwell: number;
  setDwell: (seconds: number) => void;
  progress: Map<string, SceneProgress>;
}

export const ScenePlayer = forwardRef<PlayerRef, VideoPlayerProps & SceneOptions>(function ScenePlayer(
  { sceneHost = communitySceneHost, renderBlock, onComplete, tools, progressStore, progressScope, progressSync, onProgressError, ...input },
  ref,
) {
  const shell = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const update = () => setFull(document.fullscreenElement === shell.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  const [visible, showDirectory] = useState(false);
  const [directoryWidth, setDirectoryWidth] = useState<number>();
  const directory: DirectoryState = {
    id: React.useId(),
    visible,
    width: directoryWidth,
    resize: setDirectoryWidth,
    toggle: () => showDirectory((open) => !open),
    close: () => {
      showDirectory(false);
      shell.current?.querySelector<HTMLButtonElement>(".pr-toggle")?.focus({ preventScroll: true });
    },
  };
  const [dwell, setDwell] = useState(input.interactiveStops === false ? 0 : Infinity);
  const session = useSceneLogin(sceneHost, input.document.projectId);
  const { epoch } = session;
  const capture = useCaptureSession(input.document,sceneHost,session.actor);
  const attach = useCallback(
    (p: PlayerRef | null) => {
      if (typeof ref === "function") ref(p);
      else if (ref) ref.current = p;
    },
    [ref],
  );
  const { projectId, graph } = input.document;
  const revision = playbackRevision(input.document);
  const scope = progressScope;
  const resume = useMemo<SceneResume>(() => ({
    cursor: [], completed: false, pages: new Map(), interacted: false,
  }), [projectId, revision, scope, progressStore, progressSync]);
  const checkpoint = usePlaybackProgress(projectId, revision, {
    progressStore, progressScope: scope, progressSync, onProgressError,
  }, () => {
    if (!resume.cursor.length) return null;
    const pages = new Map(resume.restored?.pages.map(page => [JSON.stringify(page.path), page]));
    for (const [key, read] of resume.pages) {
      const page = read();
      if (page) pages.set(key, page);
    }
    return { cursor: resume.cursor, completed: resume.completed, pages: [...pages.values()] };
  });
  const progress = useMemo(() => {
    resume.restored = checkpoint.restored;
    resume.cursor = checkpoint.restored?.cursor ?? [];
    resume.completed = checkpoint.restored?.revision === revision && checkpoint.restored.completed === true;
    resume.pages.clear();
    return new Map<string, SceneProgress>();
  }, [resume, revision, checkpoint.restored, epoch, sceneHost]);
  const valid = useMemo(() => {
    try {
      parseDocument(input.document);
      return true;
    } catch {
      return false;
    }
  }, [input.document]);
  if (!valid) return <div role="alert">Invalid Promeo project</div>;
  return (
    <div
      className="pr-player"
      ref={shell}
      style={input.style}
      onPointerDownCapture={() => { resume.interacted = true; checkpoint.touch(); }}
      onKeyDownCapture={() => { resume.interacted = true; checkpoint.touch(); }}
      onKeyDown={(e) => {
        if (visible && e.key === "Escape" && !e.defaultPrevented && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.stopPropagation();
          directory.close();
        }
      }}
    >
      <style>{controlsStyle + sceneStyle}</style>
      <ProjectLevel
        key={JSON.stringify([projectId, revision, epoch, scope, checkpoint.restored?.checkpointId])}
        resume={resume}
        saveProgress={checkpoint.changed}
        input={input}
        options={{ sceneHost, renderBlock, onComplete, tools }}
        host={sceneHost}
        capture={capture}
        instancePath={[]}
        parents={[]}
        directory={directory}
        ids={[projectId]}
        path={[projectId]}
        session={session}
        progress={progress}
        dwell={dwell}
        setDwell={setDwell}
        attach={attach}
        full={full}
        fullscreen={
          input.allowFullscreen === false
            ? undefined
            : () => {
                if (document.fullscreenElement) void document.exitFullscreen();
                else void shell.current?.requestFullscreen?.();
              }
        }
      />
    </div>
  );
});

function FullscreenButton({ full, fullscreen, zh }: Pick<LevelProps, "full" | "fullscreen"> & { zh: boolean }) {
  if (!fullscreen) return null;
  const label = zh ? (full ? "退出全屏" : "全屏") : full ? "Exit full screen" : "Full screen";
  return (
    <button type="button" onClick={fullscreen} title={label} aria-label={label}>
      <PlayerIcon name={full ? "shrink" : "expand"} />
    </button>
  );
}

async function nestedBytes(asset: AssetRef, input: VideoPlayerProps) {
  const response = await fetch(input.resolveAsset(asset), { credentials: "same-origin" });
  if (!response.ok) throw new Error("Invalid nested asset");
  const data = await response.arrayBuffer();
  if (data.byteLength !== asset.size) throw new Error("Invalid nested length");
  const hash = await crypto.subtle.digest("SHA-256", data);
  const digest = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
  if (digest !== asset.sha256) throw new Error("Invalid nested checksum");
  return data;
}

function ProjectLevel(props: LevelProps) {
  const { input, parents, directory, ids, path, back, progress, options, resume, saveProgress } = props;
  const project = input.document;
  const { name, locale } = projectData(project.graph);
  const zh = /^zh/i.test(locale);
  const ordered = useMemo(() => scenes(project.graph), [project.graph]);
  // Warm the session during the introduction, including for nested lessons.
  // Projects made up entirely of public pages need no account service.
  const enableSession = props.session.enable;
  useEffect(() => {
    if ((props.capture.release && props.capture.identified) || ordered.some((item) => requiresLogin(item.data))) enableSession();
  }, [ordered, enableSession,props.capture.release,props.capture.identified]);
  const prefix = path.length;
  const savedPath = resume.restored?.cursor;
  const matchesPath = path.every((id, i) => savedPath?.[i] === id);
  const [index, setIndex] = useState(() => matchesPath ? Math.max(0, ordered.findIndex(page => page.issue.id === savedPath?.[prefix])) : 0);
  const [finished, setFinished] = useState(!back && resume.completed && matchesPath &&
    ordered.some(page => page.issue.id === savedPath?.[prefix]));
  const [autoPlay, setAutoPlay] = useState(!resume.restored && !!input.autoPlay);
  const metadata = useMemo(() => sceneResumeMetadata(project), [project]);
  const savedPages = useMemo(() => new Map(resume.restored?.pages.map(page => [JSON.stringify(page.path), page])), [resume.restored]);
  const opening = useRef(0);
  const restoringChild = useRef(false);
  const [startAnimation, setStartAnimation] = useState(false);
  const [child, setChild] = useState<SheetBlock>();
  const nested = useVideoArchive();
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  for (const page of ordered) {
    const address = [...path, page.issue.id];
    const storedKey = JSON.stringify(address);
    const saved = savedPages.get(storedKey);
    if (saved && !progress.has(storedKey)) {
      progress.set(storedKey, restoreSceneProgress(saved, page, metadata));
    }
  }
  const scene = ordered[index];
  const scenePath = [...path, scene.issue.id];
  const key = JSON.stringify(scenePath);
  if (!progress.has(key)) progress.set(key, initialProgress());
  const state = progress.get(key)!;
  const states = ordered.map((item) => progress.get(JSON.stringify([...path, item.issue.id])));
  const parent = () => back?.(false);
  const open = async (block: SheetBlock, restoring = false) => {
    const request = ++opening.current;
    if (ids.length >= MAX_PROJECT_LEVELS) throw new Error("Nested project depth exceeded");
    const bytes = await nestedBytes(blockAsset(block)!, input);
    if (!mounted.current || request !== opening.current) return;
    const archive = await nested.open(bytes);
    if (!mounted.current || request !== opening.current || (restoring && resume.interacted)) return;
    if (
      !archive ||
      (restoring && archive.playback.document.projectId !== savedPath?.[prefix + 2]) ||
      ids.includes(archive.playback.document.projectId) ||
      !scenes(archive.playback.document.graph).length
    ) {
      nested.close();
      throw new Error("Invalid or recursive nested project");
    }
    setAutoPlay(false);
    setStartAnimation(false);
    setChild(block);
    if (!restoring) {
      resume.cursor = [...scenePath, block.blockId, archive.playback.document.projectId,
        scenes(archive.playback.document.graph)[0]!.issue.id];
      saveProgress(true);
    }
  };
  useLayoutEffect(() => {
    for (const page of ordered) {
      const address = [...path, page.issue.id];
      const storedKey = JSON.stringify(address);
      resume.pages.set(storedKey, () => {
        const state = progress.get(storedKey);
        return state && saveSceneProgress(page, metadata, address, state);
      });
    }
    if (!child && (!matchesPath || scene.issue.id !== savedPath?.[prefix] || resume.cursor.length <= scenePath.length)) {
      resume.cursor = scenePath;
    }
  }, [child, index, metadata, ordered, progress, resume]);
  useEffect(() => {
    // Resolve each embedded project from its current parent page; a missing child leaves the parent playable.
    if (finished || resume.interacted || restoringChild.current || !matchesPath || scene.issue.id !== savedPath?.[prefix]) return;
    const block = scene.data.sheet?.blocks.find(block =>
      block.prototypeId === "promeo" && block.blockId === savedPath[prefix + 1]);
    if (block && (!requiresLogin(scene.data) || props.session.actor)) {
      restoringChild.current = true;
      void open(block, true).catch(() => { resume.cursor = scenePath; });
    }
    // This effect restores at most once per mounted level and signed-in identity.
  }, [props.session.actor]);
  if (child && nested.loaded) {
    const playback = nested.loaded.playback;
    const leave = (completed: boolean) => {
      if (completed) state.completed.add(child.blockId);
      else state.pendingAdvance = undefined;
      setChild(undefined);
      nested.close();
      resume.cursor = scenePath;
      saveProgress(true);
    };
    return (
      <ProjectLevel
        {...props}
        input={{ ...input, autoPlay: false, document: playback.document, resolveAsset: playback.resolveAsset }}
        parents={[...parents, { name, scene, state, blockId: child.blockId, returnTo: () => leave(false) }]}
        ids={[...ids, playback.document.projectId]}
        path={[...scenePath, child.blockId, playback.document.projectId]}
        instancePath={[...props.instancePath,child.blockId]}
        back={leave}
      />
    );
  }
  const navigate: ViewProps["navigate"] = (target, play = false, animation) => {
    opening.current++;
    if (target === ordered.length) {
      if (back) back(true);
      else {
        for(const item of progress.values()) {
          const revealed=[];
          for(const [key,review] of item.reviews) {
            item.revealed.add(key);
            if(review.definition?.reveal==="OnProjectComplete") revealed.push(review.definition);
          }
          props.capture.markExposed(revealed);
        }
        setFinished(true);
        resume.completed = true;
        saveProgress(true);
        options.onComplete?.();
      }
    } else {
      if (animation) {
        const landing = ordered[target]!;
        const landingKey = JSON.stringify([...path, landing.issue.id]);
        const resume = progress.get(landingKey) ?? initialProgress();
        resume.frame = animation === -1 ? Math.max(0, landing.data.durationInFrames - 1) : 0;
        resume.pendingAdvance = undefined;
        progress.set(landingKey, resume);
      }
      setAutoPlay(play);
      setStartAnimation(animation === 1);
      resume.cursor = [...path, ordered[target]!.issue.id];
      setIndex(target);
      saveProgress(true);
    }
  };
  return (
    <section className="pr-level">
      <header className="pr-bar">
        {back && (
          <button className="pr-back" onClick={parent}>
            <PlayerIcon name="left" />
            {zh ? "返回" : "Back"}
          </button>
        )}
        <nav className="pr-path" aria-label={zh ? "工程路径" : "Project path"}>
          {parents.map((part, i) => (
            <React.Fragment key={i}>
              <button onClick={part.returnTo} title={part.name}>
                {part.name}
              </button>
              <span> / </span>
              <button onClick={part.returnTo} title={part.scene.data.name}>
                {part.scene.data.name}
              </button>
              <span> / </span>
            </React.Fragment>
          ))}
          <strong title={name} aria-current="location">
            {name}
          </strong>
        </nav>
        {!finished && (
          <button
            className="pr-toggle"
            aria-expanded={directory.visible}
            aria-controls={directory.visible ? directory.id : undefined}
            aria-label={directory.visible ? (zh ? "收起目录" : "Hide pages") : zh ? "显示目录" : "Show pages"}
            onClick={directory.toggle}
          >
            <PlayerIcon name="pages" size={18} />
            <span>{zh ? "目录" : "Pages"}</span>
          </button>
        )}
        {finished && <FullscreenButton {...props} zh={zh} />}
      </header>
      {!back && <CaptureNotice session={props.capture} zh={zh}/>}
      {finished ? (
        <div className="pr-login pr-summary">
          <PlayerIcon name="check" size={36} />
          <h2>{zh ? "已完成" : "Completed"}</h2>
          {Array.from(progress.entries()).flatMap(([path,item])=>Array.from(item.reviews.entries()).map(
            ([key,review])=><AnswerReview key={path+key} {...review} value={
              review.definition ? props.capture.reviewValue(review.definition,review.value) : review.value
            }/>))}
          <button
            onClick={() => {
              setFinished(false);
              setAutoPlay(false);
              setStartAnimation(false);
              resume.completed = false;
              resume.cursor = [...path, ordered[0]!.issue.id];
              setIndex(0);
              saveProgress(true);
            }}
          >
            {zh ? "回顾内容" : "Review"}
          </button>
        </div>
      ) : (
        <SceneView
          key={key}
          {...props}
          ordered={ordered}
          states={states}
          name={name}
          index={index}
          scene={scene}
          state={state}
          navigate={navigate}
          open={open}
          autoPlay={autoPlay}
          startAnimation={startAnimation}
        />
      )}
    </section>
  );
}

interface ViewProps extends LevelProps {
  ordered: ScenePlacement[];
  states: (SceneProgress | undefined)[];
  name: string;
  scene: ScenePlacement;
  index: number;
  state: SceneProgress;
  navigate: (target: number, play?: boolean, animation?: -1 | 1) => void;
  open: (block: SheetBlock) => Promise<void>;
  autoPlay: boolean;
  startAnimation: boolean;
}

const defaultLayout: PanelLayout = { direction: "horizontal", videoFirst: true, videoRatio: 0.56 };
const sceneVideoStyle: React.CSSProperties = { width: "100%", height: "100%" };

function SceneView(props: ViewProps) {
  const { scene, input, options, host, state, dwell, setDwell, index, ordered, navigate, path } = props;
  const restricted = requiresLogin(scene.data);
  const { session } = props;
  const actor = restricted ? session.actor : null;
  const checking = restricted && actor === undefined;
  const locked = restricted && !actor;
  const playable = scene.hasVideo && !locked;
  const { sheet } = scene.data;
  const { locale } = projectData(input.document.graph);
  const zh = /^zh/i.test(locale);
  const split = !!sheet && scene.hasVideo;
  const [layout, setLayout] = useState(state.layout ?? scene.data.layout ?? defaultLayout);
  const [narrow, setNarrow] = useState(false);
  const [verticalOverride, setVerticalOverride] = useState(!!state.overrideDirection);
  const deadline = useRef(state.pendingAdvance);
  const [waiting, setWaiting] = useState<"timer" | "ready" | null>(() =>
    deadline.current === undefined || dwell === Infinity
      ? null
      : deadline.current <= Date.now()
        ? "ready"
        : "timer",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const [, refresh] = React.useReducer((n) => n + 1, 0);
  const active = useRef(true);
  const body = useRef<HTMLDivElement>(null);
  const panels = useRef<HTMLDivElement>(null);
  const [player, setPlayer] = useState<PlayerRef | null>(null);
  const attach = useCallback(
    (p: PlayerRef | null) => {
      setPlayer(p);
      props.attach(p);
    },
    [props.attach],
  );
  const stepRef = useRef<((direction: -1 | 1) => boolean) | null>(null);
  const startAnimation = useRef(props.startAnimation);
  const last = index === ordered.length - 1;
  const status = completion(scene.data, scene.hasVideo, state);
  const [reviewing,setReviewing]=useState(false);
  const advancing=useRef(false);
  const items=useMemo(()=>captureDefinitions(input.document.graph,props.instancePath)
    .filter(item=>item.sceneId===scene.issue.id),[input.document.graph,scene.issue.id,JSON.stringify(props.instancePath)]);
  useLayoutEffect(()=>{
    if(items.length && props.capture.release){
      props.capture.restore(items,state);
      refresh();
    }
  },[items,props.capture.restore,state,props.capture.release]);
  const ready = !locked && status.ready && !props.capture.loading;
  const pendingMastery = status.pending.filter(requiresCorrectCapture);
  const canTryMastery = !locked && status.mediaReady && pendingMastery.length > 0 && !props.capture.loading;
  const masteryMessage = () => {
    const wrong = pendingMastery.some(block => state.masteryChecked.has(block.blockId) && masteryGrade(block, state.answers.get(block.blockId)) === false);
    return wrong ? (zh ? "回答错误，请重试。" : "Incorrect. Try again.") :
      (zh ? "请先正确回答本页问题。" : "Choose the correct answer to continue.");
  };
  const limit = reachablePage(index, ready, props.states);
  const vertical = (!verticalOverride && narrow) || layout.direction === "vertical";
  const changeLayout = (patch: Partial<PanelLayout>) => {
    state.layout = { ...layout, ...patch };
    setLayout(state.layout);
  };
  useLayoutEffect(() => {
    active.current = true;
    state.pendingAdvance = undefined;
    const observer = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < 670));
    observer.observe(panels.current!);
    return () => {
      active.current = false;
      observer.disconnect();
    };
  }, []);
  const stopWait = useCallback(() => {
    state.pendingAdvance = undefined;
    setWaiting(null);
  }, [state]);
  const saveProgress = props.saveProgress;
  const onEnd = useCallback(() => {
    saveProgress(true);
    deadline.current = Date.now() + dwell * 1000;
    setWaiting(dwell === Infinity ? null : dwell > 0 ? "timer" : "ready");
    setError("");
    refresh();
  }, [dwell, saveProgress]);
  useEffect(() => {
    if (waiting !== "timer") return;
    const handle = setTimeout(() => setWaiting("ready"), Math.max(0, deadline.current! - Date.now()));
    return () => clearTimeout(handle);
  }, [waiting, dwell]);

  const locate = () => {
    const blockId = status.pending[0]?.blockId;
    const target = Array.from(panels.current!.querySelectorAll<HTMLElement>("[data-kandas-block-id]")).find(
      (el) => el.dataset.kandasBlockId === blockId,
    );
    target?.focus();
    target?.scrollIntoView({ block: "nearest" });
  };
  const advance = async (automatic = false, target = index + 1, animation?: 1) => {
    if (locked || busy || advancing.current || !active.current) return;
    // Check only on an explicit forward action, never on selection or timer.
    // First correct check on an intermediate page holds the feedback for the learner.
    let currentReady = ready;
    if (!automatic && canTryMastery && checkMasteryAnswers(scene.data,state)) {
      saveProgress(true);
      refresh();
      const checked = completion(scene.data,scene.hasVideo,state);
      currentReady = !locked && checked.ready && !props.capture.loading;
      if (!currentReady) {
        setError(masteryMessage());
        locate();
        return;
      }
      setError("");
      if (!last) return;
    }
    if (!currentReady || (target > limit && !last)) {
      if (canTryMastery) setError(masteryMessage());
      locate();
      return;
    }
    player?.pause();
    advancing.current=true;
    setBusy(true);
    stopWait();
    setError("");
    try {
      if(items.length && !reviewing) {
        const changes=items.filter(item=>!state.committed.has(item.blockId) || state.resubmit.has(item.blockId));
        await props.capture.commit(changes,state);
        if(!active.current) return;
        if(finishReviews(sheet!.blocks,input.document,state,items)) {
          props.capture.markExposed(items.filter(i=>i.reveal==="OnPageComplete" && state.revealed.has(i.blockId)));
          setReviewing(true);
          saveProgress(true);
          return;
        }
      } else if (actor && !items.length) {
        if ((await session.check()) !== actor || !active.current) return;
        await host.saveCapture?.({
          actorId: actor,
          projectId: input.document.projectId,
          sceneId: scene.issue.id,
          path,
          capture: captureSnapshot(scene.issue.id, scene.data, state),
        });
      }
      if (active.current) {
        state.passed = true;
        navigate(target, automatic, animation);
      }
    } catch {
      setError(zh ? "回答保存失败，请重试。" : "Unable to save responses. Try again.");
    } finally {
      advancing.current=false;
      if (active.current) setBusy(false);
    }
  };
  // Expiry is latched. A late answer need not wait a second time. Never take
  // focus away mid-entry or leave the final page without explicit completion.
  useEffect(() => {
    if (!reviewing && waiting === "ready" && ready && !last && !busy && !typing) void advance(true);
  }, [waiting, ready, last, busy, typing, reviewing]);

  const openProject = async (block: SheetBlock) => {
    if (locked || busy) return;
    if (props.ids.length >= MAX_PROJECT_LEVELS) {
      setError(
        zh
          ? "工程最多支持三层嵌套（含主工程）。"
          : "Up to three project levels are supported, including the main project.",
      );
      return;
    }
    stopWait();
    state.pendingAdvance = waiting ? deadline.current : undefined;
    player?.pause();
    setError("");
    setBusy(true);
    try {
      await props.open(block);
    } catch {
      state.pendingAdvance = undefined;
      setError(
        zh
          ? "无法打开子工程，请检查文件及嵌套路径。"
          : "Cannot open this project. Check the file and nesting path.",
      );
    } finally {
      if (active.current) setBusy(false);
    }
  };
  const select = (target: number) => {
    if (busy || target === index || target > limit || target < 0) return;
    if (target < index) navigate(target);
    else void advance(false, target);
  };
  const step = (direction: -1 | 1) => {
    const frame = player?.getCurrentFrame() ?? 0;
    if (direction < 0) {
      if (playable && stepRef.current?.(-1)) {
        setError("");
        stepRef.current?.(-1);
      } else if (index > 0) {
        player?.pause();
        navigate(index - 1, false, -1);
      } else {
        setError(zh ? "已到开头，没有上一段动画或上一页。" : "There is no previous animation or page.");
      }
    } else if (locked) {
      setError(checking
        ? (zh ? "正在验证账号，请稍候。" : "Checking your account. Please wait.")
        : session.unavailable
          ? (zh ? "账号服务暂不可用，请重新验证。" : "The account service is unavailable. Try checking again.")
          : (zh ? "请先登录，再继续本页。" : "Sign in to continue this page."));
    } else if (playable && !stepRef.current) {
      setError(zh ? "动画还在加载，请稍候。" : "The animation is loading. Please wait.");
    } else if (playable && (frame < scene.data.durationInFrames - 1 || (frame === 0 && !state.ended))) {
      setError("");
      stepRef.current?.(direction);
    } else if (!status.mediaReady) {
      setError(zh ? "请先播放到本页视频结束，再继续。" : "Play this page’s video through to the end to continue.");
    } else if (canTryMastery) {
      void advance();
    } else if (status.pending.length) {
      const block = status.pending[0]!;
      const title = blockTitle(block, locale);
      if (block.prototypeId === "promeo") {
        setError(zh ? `请先完成「${title}」，再选择“完成并返回”。` : `Complete “${title}” and select Finish & return.`);
      } else {
        setError(title
          ? (zh ? `请先填写「${title}」。` : `Answer “${title}” to continue.`)
          : (zh ? "请先填写本页的必填项。" : "Fill in the required fields on this page."));
      }
    } else if (last) {
      setError(zh ? "已到最后一页，请点击底部的完成按钮。" : "This is the last page. Use the Finish button below.");
    } else {
      void advance(false, index + 1, 1);
    }
  };

  // The old page's focused button is removed on navigation. Keep shortcuts
  // active in a standalone viewer without taking keys from an editor or Sheet.
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      const shell = body.current?.closest(".pr-player");
      if (!shell || !(e.target instanceof HTMLElement)) return;
      if (!shell.contains(e.target) && !(e.target === document.body && shell.closest(".promeo-shell"))) return;
      if (e.key === "Escape" && e.target === document.body && props.directory.visible) {
        props.directory.close();
        e.preventDefault();
        return;
      }
      if (
        busy ||
        e.defaultPrevented ||
        e.isComposing ||
        e.repeat ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey ||
        (e.target as HTMLElement).closest(".pr-sheet,input,select,textarea,[contenteditable],[role=dialog]") ||
        (e.key === " " && (e.target as HTMLElement).closest("button"))
      )
        return;
      if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "PageDown" || e.key === "ArrowDown") void advance();
      else if ((e.key === "PageUp" || e.key === "ArrowUp") && index) navigate(index - 1);
      else if (e.key === " " && playable && player) {
        if (waiting && !last) stopWait();
        else player.toggle();
      } else if (e.key.toLowerCase() === "f" && props.fullscreen) props.fullscreen();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  });
  const navigation = {
    zh,
    directory: props.directory,
    index,
    count: ordered.length,
    busy,
    previous: () => select(index - 1),
    next: !last && (ready || canTryMastery) ? () => void advance() : undefined,
  };
  const tools = (
    <>
      {last && !locked && (
        <button
          type="button"
          className="pr-primary"
          disabled={busy || (!ready && !canTryMastery)}
          onClick={() => void advance()}
        >
          {props.back ? (zh ? "完成并返回" : "Finish & return") : zh ? "完成" : "Finish"}
          <PlayerIcon name="check" size={16} />
        </button>
      )}
      {playable && (
        <PageDwell
          seconds={dwell}
          waiting={waiting === "timer" && !last}
          chinese={zh}
          onChange={(n) => {
            stopWait();
            setDwell(n);
          }}
        />
      )}
      {!props.back && playable && options.tools}
      <FullscreenButton {...props} zh={zh} />
    </>
  );
  return (
    <div className="pr-body" tabIndex={0} aria-busy={busy} ref={body}>
      <div className="pr-toolbar">
        <strong>
          {index + 1} · {scene.data.name}
        </strong>
        <div className="pr-progress" aria-live="polite">
          {!locked && status.required.length > 0 && (
            <button onClick={locate}>
              {zh ? "已完成" : "Done"} {status.required.length - status.pending.length}/{status.required.length}
            </button>
          )}
          {!locked && !status.mediaReady && <small>{zh ? "请播放完本节" : "Finish the video"}</small>}
          {ready && !last && (
            <span className="pr-ready">
              <PlayerIcon name="check" size={16} />
              {zh ? "下一页已解锁" : "Next page unlocked"}
            </span>
          )}
        </div>
      </div>
      <div className="pr-workspace">
        <div
          ref={panels}
          className="pr-panels"
          data-split={split}
          data-vertical={vertical}
          data-video-first={layout.videoFirst}
          inert={busy}
          onFocus={(e) =>
            setTyping(
              !!e.target.closest(".pr-sheet input[type=text],.pr-sheet input:not([type]),.pr-sheet textarea"),
            )
          }
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setTyping(false);
          }}
          style={
            {
              "--video-size": layout.videoRatio + "fr",
              "--sheet-size": 1 - layout.videoRatio + "fr",
              "--sheet-share": 1 - layout.videoRatio,
            } as React.CSSProperties
          }
        >
          {checking && scene.hasVideo && <div className="pr-video" aria-busy="true" />}
          {locked && !checking && scene.hasVideo && (
            <div className="pr-video pr-video-locked">
              <PlayerIcon name="lock" size={30} />
              <span>{zh ? "登录后可播放视频" : "Sign in to play the video"}</span>
            </div>
          )}
          {playable && (
            <div className="pr-video">
              <div className="pr-screen">
                <VideoPlayer
                  ref={attach}
                  document={input.document}
                  registry={input.registry}
                  subtitleMode={input.subtitleMode}
                  activeSceneId={scene.issue.id}
                  resolveAsset={input.resolveAsset}
                  autoPlay={props.autoPlay && !state.frame && !state.ended}
                  controls={false}
                  clickToPlay
                  allowFullscreen={false}
                  style={sceneVideoStyle}
                />
              </div>
            </div>
          )}
          {split && (
            <div
              className="pr-divider"
              tabIndex={0}
              role="separator"
              aria-label={zh ? "调整面板" : "Resize panels"}
              aria-orientation={vertical ? "horizontal" : "vertical"}
              aria-valuemin={20}
              aria-valuemax={80}
              aria-valuenow={Math.round(layout.videoRatio * 100)}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const r = panels.current!.getBoundingClientRect();
                const ratio = vertical ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
                changeLayout({
                  videoRatio: Math.min(0.8, Math.max(0.2, layout.videoFirst ? ratio : 1 - ratio)),
                });
              }}
              onKeyDown={(e) => {
                if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(e.key)) return;
                e.preventDefault();
                const sign = (e.key === "ArrowRight" || e.key === "ArrowDown") === layout.videoFirst ? 1 : -1;
                changeLayout({ videoRatio: Math.min(0.8, Math.max(0.2, layout.videoRatio + sign * 0.05)) });
              }}
            />
          )}
          {checking && (
            <section className="pr-sheet pr-loading" role="status">
              {zh ? "正在加载课程…" : "Loading lesson…"}
            </section>
          )}
          {locked && !checking && <SceneLogin session={session} host={host} zh={zh} />}
          {sheet && !locked && (
            <SheetPanel
              sheet={sheet}
              locale={locale}
              progress={state}
              resolveAsset={input.resolveAsset}
              openProject={openProject}
              change={() => {
                setError("");
                // Editing a submitted answer invalidates completion up the required branch.
                for (const parent of [...props.parents].reverse()) {
                  parent.state.completed.delete(parent.blockId);
                  if (!parent.scene.data.completionRequirements?.includes("all-nested-projects")) break;
                  parent.state.passed = false;
                }
                saveProgress();
                refresh();
              }}
              renderBlock={options.renderBlock}
              defaults={projectData(input.document.graph).captureDefaults}
              reviewing={reviewing}
              repeat={()=>{state.passed=false;saveProgress(true);refresh();}}
            />
          )}
          {split && (
            <SheetDock
              zh={zh}
              vertical={vertical}
              videoFirst={layout.videoFirst}
              onPlace={(placement) => {
                state.overrideDirection = true;
                setVerticalOverride(true);
                changeLayout(placement);
              }}
            />
          )}
        </div>
        <SceneDirectory
          {...props}
          locale={locale}
          limit={limit}
          loginRequired={locked}
          busy={busy}
          select={select}
        />
      </div>
      {reviewing && <div className="pr-capture-note">
        {zh?"已揭晓本页答案":"Page answers revealed"}
        <button disabled={busy} onClick={()=>void advance()}>{zh?"继续":"Continue"}</button>
      </div>}
      {error && <div role="alert">{error}</div>}
      {playable ? (
        <SceneVideoBar
          {...navigation}
          input={input}
          scene={scene}
          progress={state}
          player={player}
          dwell={dwell}
          stepRef={stepRef}
          step={step}
          startAnimation={startAnimation}
          onProgress={props.directory.visible ? refresh : undefined}
          saveProgress={saveProgress}
          waiting={!!waiting && !last}
          onEnd={onEnd}
          stopWait={stopWait}
        >
          {tools}
        </SceneVideoBar>
      ) : (
        <SceneBar {...navigation}>{tools}</SceneBar>
      )}
    </div>
  );
}
