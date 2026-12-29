import React, { useEffect, useState, useMemo, useId } from "react";
import {
  AbsoluteFill,
  Sequence,
  Video,
  Audio,
  Img,
  Freeze,
  Loop,
  useCurrentFrame,
  useVideoConfig,
  delayRender,
  continueRender,
  cancelRender,
} from "remotion";
import { Lottie } from "@remotion/lottie";
import {
  segments,
  scenes,
  projectData,
  validateLottie,
  isSubtitleTrack,
  subtitleTracks,
  isStudioRenderer,
  studioClip,
  type AssetResolver,
  type AssetRef,
  type SegmentData,
  type VideoDocument,
} from "@prompthon/promeo-contracts";
import { animated, animationStyle, transitionStyle, clamp } from "./motion.js";
import {
  missingRenderers,
  type RendererRegistry,
  type SegmentRendererProps,
} from "./registry.js";
import { animatedStudio, effectFilter, GradeFilter, RichText, StudioBackdrop, StudioShape, studioVisuals } from "./studio-visuals.js";

export interface VideoCompositionProps {
  /** Restrict playback to one Scene while keeping global layers on the project clock. */
  activeSceneId?: string;
  document: VideoDocument;
  resolveAsset: AssetResolver;
  registry?: RendererRegistry;
  subtitleMode?: "auto" | "original" | "off";
}
function Font({
  asset,
  family,
  resolveAsset,
}: {
  asset: AssetRef;
  family: string;
  resolveAsset: AssetResolver;
}) {
  const [handle] = useState(() => delayRender("Loading project font"));
  useEffect(() => {
    let active = true;
    const font = new FontFace(
      family,
      `url(${JSON.stringify(resolveAsset(asset))})`,
    );
    font
      .load()
      .then((f) => {
        if (active) {
          document.fonts.add(f);
          continueRender(handle);
        }
      })
      .catch(cancelRender);
    return () => {
      active = false;
      document.fonts.delete(font);
      continueRender(handle);
    };
  }, [asset.id, asset.version, family, handle, resolveAsset]);
  return null;
}
function LottieAsset({
  url,
  d,
  fps,
}: {
  url: string;
  d: SegmentData;
  fps: number;
}) {
  const [data, setData] = useState<any>(null),
    [handle] = useState(() => delayRender("Loading Lottie"));
  useEffect(() => {
    const abort = new AbortController();
    fetch(url, { signal: abort.signal })
      .then((r) => {
        if (!r.ok) throw new Error("Lottie asset unavailable");
        return r.json();
      })
      .then((d) => {
        validateLottie(d);
        setData(d);
        continueRender(handle);
      })
      .catch((e) => {
        if (e.name !== "AbortError") cancelRender(e);
      });
    return () => {
      abort.abort();
      continueRender(handle);
    };
  }, [url, handle]);
  return data ? (
    <Freeze frame={0} active={d.freeze}>
      <Lottie
        animationData={data}
        trimBefore={Math.round(d.sourceStartSeconds * data.fr)}
        playbackRate={(d.speed * data.fr) / fps}
        loop={d.loop}
        style={{ width: "100%", height: "100%" }}
      />
    </Freeze>
  ) : null;
}
function Captions({ d, frame }: { d: SegmentData; frame: number }) {
  const cue = Object.values(d.cues).find(
    (c) => frame >= c.startFrame && frame < c.endFrame,
  );
  if (!cue) return null;
  if (d.captionStyle === "plain") {
    if (isSubtitleTrack(d)) return <span style={{
      background: "#081017e0", padding: "0.15em 0.46em", borderRadius: "0.2em", overflowWrap: "anywhere",
    }}>{cue.text}</span>;
    return cue.text;
  }
  const tokens = cue.text.match(
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+|\s+/gu,
  ) ?? [cue.text];
  const words =
    cue.words && Object.keys(cue.words).length
      ? Object.values(cue.words).sort((a, b) => a.startFrame - b.startFrame)
      : tokens.map((text, i, all) => ({
          text,
          startFrame:
            cue.startFrame + ((cue.endFrame - cue.startFrame) * i) / all.length,
          endFrame:
            cue.startFrame +
            ((cue.endFrame - cue.startFrame) * (i + 1)) / all.length,
        }));
  let cursor = 0;
  return (
    <span
      style={{
        background: d.captionStyle === "pill" ? "#10121bde" : undefined,
        padding: d.captionStyle === "pill" ? "12px 24px" : undefined,
        borderRadius: 20,
      }}
    >
      {words.map((w, i) => {
        const found = cue.text.indexOf(w.text, cursor),
          prefix =
            found >= cursor ? cue.text.slice(cursor, found) : i ? " " : "";
        cursor = found >= cursor ? found + w.text.length : cursor;
        return (
          <React.Fragment key={i}>
            {prefix}
            <span
              style={{
                color:
                  frame >= w.startFrame && frame < w.endFrame
                    ? "#ff9358"
                    : undefined,
              }}
            >
              {w.text}
            </span>
          </React.Fragment>
        );
      })}
      {cue.text.slice(cursor)}
    </span>
  );
}
function Shape({ d, frame }: { d: SegmentData; frame: number }) {
  if (d.shape === "particles")
    return (
      <svg
        viewBox={`0 0 ${d.width} ${d.height}`}
        style={{ width: "100%", height: "100%" }}
      >
        {Array.from({ length: 40 }, (_, i) => (
          <circle
            key={i}
            cx={(Math.sin(i * 17.23) * 0.5 + 0.5) * d.width}
            cy={((i * 19 + frame * 2) % (d.height + 40)) - 20}
            r={3 + (i % 8)}
            fill={d.color}
            opacity={0.25 + (i % 4) * 0.2}
          />
        ))}
      </svg>
    );
  return (
    <svg
      viewBox={`0 0 ${d.width} ${d.height}`}
      style={{ width: "100%", height: "100%", overflow: "visible" }}
    >
      {d.shape === "ellipse" ? (
        <ellipse
          cx={d.width / 2}
          cy={d.height / 2}
          rx={Math.max(0, d.width / 2 - d.strokeWidth / 2)}
          ry={Math.max(0, d.height / 2 - d.strokeWidth / 2)}
          fill={d.color}
          stroke={d.stroke}
          strokeWidth={d.strokeWidth}
        />
      ) : d.shape === "line" ? (
        <line
          x1="0"
          y1={d.height / 2}
          x2={(d.width * d.progress) / 100}
          y2={d.height / 2}
          stroke={d.color}
          strokeWidth={d.strokeWidth || 8}
          strokeLinecap="round"
        />
      ) : d.shape === "arc" ? (
        <circle
          cx={d.width / 2}
          cy={d.height / 2}
          r={Math.min(d.width, d.height) * 0.4}
          fill="none"
          stroke={d.color}
          strokeWidth={d.strokeWidth || 12}
          pathLength="100"
          strokeDasharray={`${d.progress} 100`}
          transform={`rotate(-90 ${d.width / 2} ${d.height / 2})`}
        />
      ) : (
        <rect
          width={d.width}
          height={d.height}
          rx={d.borderRadius}
          fill={d.color}
          stroke={d.stroke}
          strokeWidth={d.strokeWidth}
        />
      )}
    </svg>
  );
}
function Standard({ data: d, frame, fps, resolveAsset }: SegmentRendererProps) {
  const style: React.CSSProperties = {
      width: "100%",
      height: "100%",
      // Keep short image/video layers on their own box, independent of text baselines.
      display: "block",
      objectFit: d.fit,
    },
    profile = studioClip(d),
    processed = profile.media && d.rendererAssets?.processed,
    source = processed || d.asset,
    src = source ? resolveAsset(source) : "",
    start = processed ? profile.media!.offset : d.sourceStartSeconds,
    rate = processed ? 1 : d.speed;
  if (profile.compound) {
    return <>{profile.compound.map(({ id, data }) => (
      <Sequence key={id} from={data.startFrame} durationInFrames={data.durationInFrames} layout="none">
        <Segment data={data} muted={d.volume === 0} resolveAsset={resolveAsset} registry={{}} />
      </Sequence>
    ))}</>;
  }
  const volume = (f: number) =>
    d.volume *
    Math.min(
      d.fadeInFrames ? clamp(f / d.fadeInFrames) : 1,
      d.fadeOutFrames ? clamp((d.durationInFrames - f) / d.fadeOutFrames) : 1,
    );
  let media: React.ReactNode = null;
  if (d.type === "video" && src) {
    const video = (
      <Video
        src={src}
        style={style}
        startFrom={Math.round(start * fps)}
        playbackRate={rate}
        volume={volume}
        muted={d.volume === 0 || d.freeze}
      />
    );
    media = d.freeze ? (
      <Freeze frame={0}>{video}</Freeze>
    ) : d.loop && d.asset?.durationSeconds ? (
      <Loop
        durationInFrames={Math.max(
          1,
          Math.round(
            ((d.asset.durationSeconds - d.sourceStartSeconds) * fps) / d.speed,
          ),
        )}
      >
        {video}
      </Loop>
    ) : (
      video
    );
  }
  if (d.type === "audio" && src) {
    const audio = (
      <Audio
        src={src}
        startFrom={Math.round(start * fps)}
        playbackRate={rate}
        volume={volume}
      />
    );
    return d.loop && d.asset?.durationSeconds ? (
      <Loop
        durationInFrames={Math.max(
          1,
          Math.round(
            ((d.asset.durationSeconds - d.sourceStartSeconds) * fps) / d.speed,
          ),
        )}
      >
        {audio}
      </Loop>
    ) : (
      audio
    );
  }
  if (d.type === "image" && src) media = <Img src={src} style={style} />;
  if (d.type === "lottie" && src)
    media = <LottieAsset url={src} d={d} fps={fps} />;
  if (d.type === "text")
    media = d.counter.enabled
      ? `${d.counter.prefix}${d.counter.value.toFixed(d.counter.decimals)}${d.counter.suffix}`
      : profile.runs?.length ? <RichText data={d} /> : d.text;
  if (d.type === "caption") media = <Captions d={d} frame={frame} />;
  if (d.type === "shape") media = profile.shape ? <StudioShape data={d} /> : <Shape d={d} frame={frame} />;
  return (
    <>
      {d.fontAsset && (
        <Font
          asset={d.fontAsset}
          family={d.fontFamily}
          resolveAsset={resolveAsset}
        />
      )}
      <div
        style={{
          width: "100%",
          height: "100%",
          display: d.type === "caption" ? "flex" : undefined,
          alignItems: "center",
          justifyContent: "center",
          padding:
            typeof d.props.padding === "string" ? d.props.padding : undefined,
          boxSizing: "border-box",
          clipPath: Object.values(d.crop).some(Boolean)
            ? `inset(${d.crop.top}% ${d.crop.right}% ${d.crop.bottom}% ${d.crop.left}%)`
            : undefined,
        }}
      >
        {media}
      </div>
    </>
  );
}
function Segment({
  data,
  resolveAsset,
  registry,
  muted,
}: {
  data: SegmentData;
  resolveAsset: AssetResolver;
  registry: RendererRegistry;
  muted: boolean;
}) {
  const filterId = useId();
  const frame = useCurrentFrame(),
    { fps } = useVideoConfig(),
    d = animated(data, frame),
    animation = animationStyle(d, frame),
    extra = isStudioRenderer(d.renderer) ? studioVisuals(d, frame, fps) : null,
    grade = studioClip(d).grade;
  if (
    d.type === "caption" &&
    !Object.values(d.cues).some(
      (c) => frame >= c.startFrame && frame < c.endFrame,
    )
  )
    return null;
  if (muted) d.volume = 0;
  const Component =
    d.renderer.id === "prompthon.standard" || isStudioRenderer(d.renderer)
      ? Standard
      : registry[`${d.renderer.id}@${d.renderer.version}`]!;
  const mask =
    d.mask.type === "circle"
      ? `circle(${d.mask.radius}% at ${d.mask.x}% ${d.mask.y}%)`
      : d.mask.type === "inset"
        ? `inset(${d.mask.radius / 2}% round ${d.borderRadius}px)`
        : "none";
  return (
    <div
      style={{
        position: "absolute",
        left: d.x,
        top: d.y,
        width: d.width,
        height: d.height,
        transform: d.rotation || animation.transform || extra?.transform
          ? `rotate(${d.rotation}deg) ${animation.transform} ${extra?.transform ?? ""}`
          : undefined,
        opacity: animation.opacity,
        clipPath: animation.clipPath || mask,
        background: d.background,
        borderRadius: d.borderRadius,
        border: `${d.borderWidth}px solid ${d.borderColor}`,
        boxShadow: d.shadow
          ? `0 ${d.shadow / 3}px ${d.shadow}px #0009`
          : undefined,
        filter: [
          d.blur || d.brightness !== 100 || d.contrast !== 100 || d.saturation !== 100 || d.grayscale || d.hue
            ? `blur(${d.blur}px) brightness(${d.brightness}%) contrast(${d.contrast}%) saturate(${d.saturation}%) grayscale(${d.grayscale}%) hue-rotate(${d.hue}deg)`
            : "",
          extra?.filter,
          grade ? `url("#${filterId}")` : "",
        ].filter(Boolean).join(" ") || undefined,
        ...extra?.style,
        fontFamily: d.fontFamily,
        fontSize: d.fontSize,
        fontWeight: d.fontWeight,
        fontStyle: d.italic ? "italic" : undefined,
        textDecoration: d.underline ? "underline" : undefined,
        color: d.color,
        textAlign: d.align,
        lineHeight: d.lineHeight,
        letterSpacing: d.letterSpacing,
        WebkitTextStroke: `${d.textStroke}px ${d.textStrokeColor}`,
        whiteSpace: "pre-wrap",
        boxSizing: "border-box",
        overflow: "hidden",
      }}
    >
      {grade && <GradeFilter id={filterId} grade={grade} />}
      <Component data={d} frame={frame} fps={fps} resolveAsset={resolveAsset} />
      {extra?.vignette && <div style={{ position: "absolute", inset: 0, background: extra.vignette }} />}
    </div>
  );
}
export function VideoComposition({
  activeSceneId,
  document,
  resolveAsset,
  registry = {},
  subtitleMode = "auto",
}: VideoCompositionProps) {
  const gradeScope = useId();
  const frame = useCurrentFrame(),
    settings = projectData(document.graph),
    clips = useMemo(() => segments(document.graph).filter(s =>
      !activeSceneId || !s.scene || activeSceneId === s.scene.issue.id), [document.graph, activeSceneId]),
    ordered = useMemo(() => scenes(document.graph), [document.graph]),
    missing = missingRenderers(document, registry);
  const { all, subtitles } = useMemo(() => {
    const { imported, original } = subtitleTracks(clips);
    const subtitles = subtitleMode === "auto" ? imported : [];
    const hidden = new Set(imported);
    if (subtitleMode === "off" || subtitles.length) original.forEach(s => hidden.add(s));
    return { all: clips.filter(s => !hidden.has(s)), subtitles };
  }, [clips, subtitleMode]);
  if (missing.length)
    throw new Error(`Missing renderers: ${missing.join(", ")}`);
  let camera = "",
    cameraOrigin = "50% 50%";
  for (const z of all.filter(
    (s) =>
      s.data.type === "zoom" &&
      s.layerData.visible &&
      frame >= s.startFrame &&
      frame < s.endFrame,
  )) {
    const p = (frame - z.startFrame) / z.data.durationInFrames,
      s = animated(z.data, frame - z.startFrame).zoom;
    cameraOrigin = `${s.x}% ${s.y}%`;
    const scale =
      s.type === "in"
        ? 1 + (s.scale - 1) * p
        : s.type === "out"
          ? s.scale - (s.scale - 1) * p
          : s.type === "in-out"
            ? 1 + (s.scale - 1) * Math.sin(p * Math.PI)
            : 1;
    camera += ` translate(${s.type === "shake" ? Math.sin(frame * 2.73) * s.scale * 3 : 0}px,${s.type === "shake" ? Math.cos(frame * 3.17) * s.scale * 3 : 0}px) scale(${scale})`;
  }
  const render = (sceneId: string | null) => {
    const clips = all.filter((s) => (s.scene?.issue.id ?? null) === sceneId &&
      s.layerData.visible && s.data.type !== "zoom").sort((a, b) => a.z - b.z);
    const byId = new Map(clips.map((clip) => [clip.issue.id, clip]));
    const transitions = new Map<string, { kind: string; progress: number; outgoing: boolean; length: number }>();
    for (const marker of clips) {
      const transition = studioClip(marker.data).transition;
      if (!transition || frame < marker.startFrame || frame >= marker.endFrame) continue;
      const a = byId.get(transition.from);
      const b = byId.get(transition.to);
      if (!a || !b || a.layer.id !== b.layer.id || a.layer.id !== marker.layer.id ||
          a.endFrame !== b.startFrame || b.startFrame !== marker.startFrame) continue;
      const length = Math.min(marker.data.durationInFrames, b.data.durationInFrames);
      const progress = clamp((frame - marker.startFrame + 1) / (length + 1));
      transitions.set(a.issue.id, { kind: transition.kind, progress, outgoing: true, length });
      transitions.set(b.issue.id, { kind: transition.kind, progress, outgoing: false, length });
      if (clips.indexOf(a) > clips.indexOf(b)) {
        clips.splice(clips.indexOf(a), 1);
        clips.splice(clips.indexOf(b), 0, a);
      }
    }
    let stack: React.ReactNode[] = [];
    for (const s of clips) {
      const p = studioClip(s.data);
      if (p.transition) continue;
      if (!p.backdrop && !transitions.has(s.issue.id)) {
        if (!p.adjustment) {
          stack.push(<Sequence key={s.issue.id} from={s.data.startFrame} durationInFrames={s.data.durationInFrames} layout="none">
            <Segment data={s.data} muted={s.layerData.muted} resolveAsset={resolveAsset} registry={registry} />
          </Sequence>);
          continue;
        }
      }
      if (p.adjustment) {
        // Leave the wrapper mounted as the playhead crosses its bounds.
        // Reparenting media elements at the cut would restart decoding/audio.
        const f = frame - s.startFrame;
        const active = f >= 0 && f < s.data.durationInFrames;
        const fade = p.adjustment.fade;
        const amount = active ? p.adjustment.strength * (fade
          ? Math.min(1, (f + 1) / fade, (s.data.durationInFrames - f) / fade)
          : 1) : 0;
        const filterId = `${gradeScope}-adjust-${clips.indexOf(s)}`;
        const gradeData = active ? animatedStudio(s.data, f) : undefined;
        const effectData = active ? studioVisuals(s.data, f, settings.fps) : undefined;
        const filter = active ? [effectFilter(gradeData?.effects, amount),
          p.grade ? `url("#${filterId}")` : ""].filter(Boolean).join(" ") : "";
        stack = [<AbsoluteFill key={s.issue.id} style={{ filter: filter || undefined,
          transform: amount === 1 ? effectData?.transform || undefined : undefined }}>
          {active && p.grade && <GradeFilter id={filterId} grade={p.grade} strength={amount} />}
          {stack}{effectData?.vignette && amount > 0 &&
            <AbsoluteFill style={{ background: effectData.vignette, opacity: amount }} />}
        </AbsoluteFill>];
        continue;
      }
      const blend = transitions.get(s.issue.id);
      const style: React.CSSProperties = {};
      if (blend && !blend.outgoing) {
        const progress = blend.progress;
        if (blend.kind === "slide") style.transform = `translateX(${(1 - progress) * 100}%)`;
        else if (blend.kind === "wipe") style.clipPath = `inset(0 ${(1 - progress) * 100}% 0 0)`;
        else {
          style.opacity = blend.kind === "black" || blend.kind === "white" ? clamp(2 * progress - 1) : progress;
          if (blend.kind === "zoom") style.transform = `scale(${1.15 - progress * 0.15})`;
          if (blend.kind === "blur") style.filter = `blur(${10 * (1 - progress)}px)`;
        }
      }
      if (blend?.outgoing && (blend.kind === "black" || blend.kind === "white"))
        style.opacity = clamp(1 - 2 * blend.progress);
      const tail = blend?.outgoing ? blend.length : 0;
      const consumed = Math.max(0, frame - s.startFrame);
      const white = blend?.outgoing && blend.kind === "white";
      stack.push(
        <Sequence key={s.issue.id} from={s.data.startFrame} durationInFrames={s.data.durationInFrames + tail} layout="none">
          {white && <AbsoluteFill style={{ background: "#fff" }} />}
          {blend?.outgoing && blend.kind === "black" && <AbsoluteFill style={{ background: "#000" }} />}
          <AbsoluteFill style={style}>
            {p.backdrop && <StudioBackdrop data={s.data} resolveAsset={resolveAsset} fps={settings.fps} />}
            <Segment data={s.data} muted={s.layerData.muted || !!blend?.outgoing && consumed >= s.data.durationInFrames}
              resolveAsset={resolveAsset} registry={registry} />
          </AbsoluteFill>
        </Sequence>,
      );
    }
    return stack;
  };
  return (
    <AbsoluteFill
      lang={settings.locale}
      style={{ background: settings.background, overflow: "hidden" }}
    >
      <AbsoluteFill
        style={{ transform: camera, transformOrigin: cameraOrigin }}
      >
        {ordered.map((s, index) => {
          if (!s.hasVideo || (activeSceneId && activeSceneId !== s.issue.id)) return null;
          const incoming =
            !activeSceneId && index > 0 ? ordered[index - 1]!.data.transition : null;
          const progress = incoming?.durationInFrames
            ? (frame - s.startFrame) / incoming.durationInFrames
            : 1;
          return (
            <Sequence
              key={s.issue.id}
              from={s.startFrame}
              durationInFrames={s.data.durationInFrames}
            >
              <AbsoluteFill
                style={{
                  background: settings.background,
                  ...(incoming ? transitionStyle(incoming, progress) : {}),
                }}
              >
                {render(s.issue.id)}
              </AbsoluteFill>
            </Sequence>
          );
        })}
        {render(null)}
      </AbsoluteFill>
      {subtitles.map(s => (
        <Sequence key={s.issue.id} from={s.startFrame} durationInFrames={s.data.durationInFrames}>
          <Segment data={s.data} resolveAsset={resolveAsset} registry={registry} muted={false} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}
