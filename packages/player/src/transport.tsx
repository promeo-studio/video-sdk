"use client";
import React, { useEffect, useState } from "react";
import type { PlayerRef } from "@prompthon/promeo-renderer/player";
import { PlayerIcon } from "./player-icons.js";

function timestamp(seconds: number) {
  const parts = [Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60];
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600));
  return parts.map(n => String(n).padStart(2, "0")).join(":");
}

/** Keep per-frame updates local to the transport, independent of the composition and navigation. */
export function Transport({ player, fps, lastFrame, chinese, waiting, slides, onToggle, onSeek }: {
  player: PlayerRef | null; fps: number; lastFrame: number; chinese: boolean;
  slides?: { index: number; pages: {startFrame:number}[] };
  waiting: boolean; onToggle: (event: React.SyntheticEvent) => void; onSeek: (frame: number) => void;
}) {
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    if (!player) return;
    const tick = () => setFrame(player.getCurrentFrame());
    const sync = () => {
      setPlaying(player.isPlaying());
      setVolume(player.getVolume());
      setMuted(player.isMuted());
      tick();
    };
    const events = ["play", "pause", "ended", "volumechange", "mutechange"] as const;
    sync();
    events.forEach(name => player.addEventListener(name, sync));
    player.addEventListener("frameupdate", tick);
    player.addEventListener("seeked", tick);
    return () => {
      events.forEach(name => player.removeEventListener(name, sync));
      player.removeEventListener("frameupdate", tick);
      player.removeEventListener("seeked", tick);
    };
  }, [player]);

  const silent = muted || volume === 0;
  const soundLabel = silent ? (chinese ? "取消静音" : "Unmute") : (chinese ? "静音" : "Mute");
  const playLabel = playing || waiting ? (chinese ? "暂停" : "Pause") : (chinese ? "播放" : "Play");
  const total = timestamp(Math.ceil((lastFrame + 1) / fps));
  const elapsed = frame === lastFrame && lastFrame > 0 ? total : timestamp(frame / fps);
  const value = slides ? slides.index : frame;
  const max = slides ? slides.pages.length - 1 : lastFrame;
  return <>
    <input className="promeo-seek" type="range" min={0} max={max} value={value}
      aria-label={slides ? (chinese ? "页码" : "Page") : (chinese ? "播放进度" : "Timeline")}
      aria-valuetext={slides ? (value + 1) + " / " + slides.pages.length : elapsed + " / " + total}
      disabled={!player || !max} style={{ "--played": (value / Math.max(1, max)) * 100 + "%" } as React.CSSProperties}
      onChange={e => onSeek(slides ? slides.pages[e.currentTarget.valueAsNumber]!.startFrame : e.currentTarget.valueAsNumber)} />
    <div className="promeo-transport">
      <button className="promeo-play" type="button" aria-label={playLabel} title={playLabel + " (Space)"}
        disabled={!player} onClick={onToggle}>
        <PlayerIcon name={playing || waiting ? "pause" : "play"} size={17} />
      </button>
      {!slides && <div className="promeo-volume">
        <button type="button" disabled={!player} aria-label={soundLabel} title={soundLabel}
          onClick={() => {
            if (!player) return;
            if (!muted && volume === 0) player.setVolume(1);
            if (silent) player.unmute();
            else player.mute();
          }}><PlayerIcon name={silent ? "muted" : "volume"} /></button>
        <div><input type="range" aria-label={chinese ? "音量" : "Volume"} min="0" max="1" step="0.01"
          value={muted ? 0 : volume} onChange={e => {
            player?.setVolume(e.currentTarget.valueAsNumber);
            player?.unmute();
          }} /></div>
      </div>}
      {!slides && <span className="promeo-clock">{elapsed}<span> / {total}</span></span>}
    </div>
  </>;
}
