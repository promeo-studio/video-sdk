"use client";
import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PlayerRef } from "@remotion/player";
import type { ResolvedInteractionMarker } from "@prompthon/promeo-contracts";
import { SectionPlayback, type SectionHold } from "./section-playback.js";

export function SectionControls({
  player,
  stops,
  lastFrame,
  controls,
  labels,
}: {
  player: PlayerRef;
  stops: ResolvedInteractionMarker[];
  lastFrame: number;
  controls: boolean;
  labels?: { previous: string; next: string };
}) {
  const [held, setHeld] = useState<SectionHold | null>(null);
  const playback = useRef<SectionPlayback | null>(null);
  useLayoutEffect(() => {
    if (!playback.current) playback.current = new SectionPlayback(player, stops, lastFrame, setHeld);
    else playback.current.update(stops, lastFrame);
  }, [player, stops, lastFrame]);
  useLayoutEffect(
    () => () => {
      playback.current?.dispose();
      playback.current = null;
    },
    [player],
  );
  const container = player.getContainerNode();
  if (!held || !container) return null;
  const label = stops.find((s) => s.id === held.markerId)?.label;
  const button: React.CSSProperties = {
    font: "inherit",
    padding: "5px 12px",
    borderRadius: 5,
    border: "1px solid #78818a",
    color: "white",
    background: "#21262c",
    cursor: "pointer",
  };
  return createPortal(
    <div
      data-promeo-section-controls=""
      role="group"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        position: "absolute",
        zIndex: 20,
        bottom: controls ? 48 : 8,
        left: "50%",
        transform: "translateX(-50%)",
        display: "flex",
        alignItems: "center",
        gap: 8,
        maxWidth: "95%",
        padding: 6,
        borderRadius: 8,
        background: "#14171bee",
        color: "white",
        font: "14px system-ui",
      }}
    >
      {label && (
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {label}
        </span>
      )}
      <button
        type="button"
        style={{ ...button, opacity: held.frame === 0 ? 0.5 : 1 }}
        disabled={held.frame === 0}
        onClick={() => playback.current?.previous()}
      >
        {labels?.previous ?? "Previous"}
      </button>
      <button type="button" style={button} onClick={(e) => playback.current?.next(e)}>
        {labels?.next ?? "Next"}
      </button>
    </div>,
    container,
  );
}
