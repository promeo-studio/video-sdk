import React, { useMemo, useState } from "react";
import { AlertTriangle, Pause, Plus, Trash2 } from "lucide-react";
import {
  id,
  projectData,
  resolveInteractionMarkers,
  scenes,
  updateNode,
  type InteractionMarker,
  type VideoDocument,
  type ScenePlacement,
} from "@prompthon/promeo-contracts";
import { formatTimecode } from "./studio-commands.js";
import { useI18n } from "./i18n.js";

type Props = {
  document: VideoDocument;
  readDocument: () => VideoDocument;
  onEdit: (doc: VideoDocument) => void;
  canEdit: boolean;
  frame: number;
  onSeek: (frame: number) => void;
  onError: (message: string) => void;
  sceneId: string;
  ordered: ScenePlacement[];
  width: number;
  zoom: number;
  address: (x: number) => number;
  pointer: (move: (event: PointerEvent) => void, end: () => void, cancel: () => void) => void;
};
const covers = (scene: ScenePlacement, frame: number) =>
  scene.startFrame <= frame && frame < scene.endFrame;

export function MarkerTrack({
  document,
  readDocument,
  onEdit,
  canEdit,
  frame,
  onSeek,
  onError,
  sceneId,
  ordered,
  width,
  zoom,
  address,
  pointer,
}: Props) {
  const { t } = useI18n();
  const [selected, select] = useState<string>();
  const [choice, setChoice] = useState<{ frame: number; sceneId: string; markerId?: string }>();
  const [drag, setDrag] = useState<{ id: string; frame: number }>();
  const project = projectData(document.graph);
  const { stops, stranded } = useMemo(
    () => resolveInteractionMarkers(document.graph, ordered),
    [document.graph, ordered],
  );
  const marker = selected ? project.interactionMarkers?.[selected] : undefined;
  const placed = stops.find((s) => s.id === selected);
  const owner = ordered.find((s) => s.issue.id === marker?.sceneId);
  const owners = choice ? ordered.filter((s) => covers(s, choice.frame)) : [];

  const change = (markerId: string, edit: (current: InteractionMarker) => InteractionMarker | null) => {
    const latest = readDocument(),
      markers = { ...projectData(latest.graph).interactionMarkers };
    if (!canEdit || !markers[markerId]) return;
    const next = edit(markers[markerId]!);
    if (next) markers[markerId] = next;
    else delete markers[markerId];
    onEdit(updateNode(latest, latest.graph.rootIssueId, { interactionMarkers: markers }));
  };
  const place = (at: number, ownerId: string, markerId?: string) => {
    const latest = readDocument(),
      markers = { ...projectData(latest.graph).interactionMarkers };
    if (!canEdit || (markerId && !markers[markerId])) return;
    const scene = scenes(latest.graph).find((s) => s.issue.id === ownerId && covers(s, at));
    if (!scene) {
      onError(t("Choose a frame inside a scene."));
      return;
    }
    if (resolveInteractionMarkers(latest.graph).stops.some((s) => s.frame === at && s.id !== markerId)) {
      onError(t("video_marker_collision"));
      return;
    }
    const key = markerId ?? id();
    markers[key] = {
      ...markers[key],
      id: key,
      kind: "pause",
      sceneId: ownerId,
      localFrame: at - scene.startFrame,
    };
    onEdit(updateNode(latest, latest.graph.rootIssueId, { interactionMarkers: markers }));
    select(key);
    setChoice(undefined);
  };
  const choosePlacement = (at: number, markerId?: string, retainOwner = false) => {
    const latest = readDocument(),
      candidates = scenes(latest.graph).filter((s) => covers(s, at));
    if (!candidates.length) {
      onError(t("Choose a frame inside a scene."));
      return;
    }
    const currentOwner = markerId
      ? projectData(latest.graph).interactionMarkers?.[markerId]?.sceneId
      : sceneId;
    const preferred = candidates.find((s) => s.issue.id === currentOwner);
    if (candidates.length === 1 || (retainOwner && preferred)) {
      place(at, (preferred ?? candidates[0]!).issue.id, markerId);
    } else setChoice({ frame: at, sceneId: (preferred ?? candidates[0]!).issue.id, markerId });
  };
  const selectMarker = (key: string) => {
    select(key);
    setChoice(undefined);
  };
  return (
    <>
      <div className="vs-marker-row">
        <div className="vs-track-label sticky">
          <button disabled={!canEdit} type="button" onClick={() => choosePlacement(frame)}>
            <Plus size={14} /> {t("Pause marker")}
          </button>
        </div>
        <div className="vs-marker-lane" style={{ width }}>
          {stops.map((stop) => (
            <button
              key={stop.id}
              type="button"
              className="vs-pause-marker"
              style={{ left: (drag?.id === stop.id ? drag.frame : stop.frame) * zoom }}
              aria-pressed={selected === stop.id}
              aria-label={
                stop.label || t("Pause at {time}", { time: formatTimecode(stop.frame, project.fps) })
              }
              title={stop.label || t("Pause marker")}
              onClick={(e) => {
                if (!e.detail) {
                  selectMarker(stop.id);
                  onSeek(stop.frame);
                }
              }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                selectMarker(stop.id);
                const startX = e.clientX,
                  origin = address(startX);
                let at = stop.frame;
                pointer(
                  (ev) => {
                    if (!canEdit) return;
                    at = Math.max(0, stop.frame + address(ev.clientX) - origin);
                    setDrag({ id: stop.id, frame: at });
                  },
                  () => {
                    setDrag(undefined);
                    if (at === stop.frame) onSeek(stop.frame);
                    else choosePlacement(at, stop.id, true);
                  },
                  () => setDrag(undefined),
                );
              }}
            >
              <Pause size={12} fill="currentColor" />
            </button>
          ))}
        </div>
      </div>
      {stranded.length > 0 && (
        <div className="vs-marker-details" role="status">
          <AlertTriangle size={15} /> {t("Repair before publishing")}
          {stranded.map((s) => (
            <button key={s.id} onClick={() => selectMarker(s.id)}>
              {s.label || t("Pause marker")} · {t("Frame {frame}", { frame: s.localFrame })}
            </button>
          ))}
        </div>
      )}
      {choice ? (
        <div className="vs-marker-details">
          <label>
            {t("Owning scene")}{" "}
            <select
              value={choice.sceneId}
              onChange={(e) => setChoice({ ...choice, sceneId: e.target.value })}
            >
              {owners.map((s) => (
                <option key={s.issue.id} value={s.issue.id}>
                  {s.data.name}
                </option>
              ))}
            </select>
          </label>
          <span>{formatTimecode(choice.frame, project.fps)}</span>
          <button
            disabled={!canEdit}
            onClick={() => place(choice.frame, choice.sceneId, choice.markerId)}
          >
            {t("Confirm marker")}
          </button>
          <button onClick={() => setChoice(undefined)}>{t("Cancel")}</button>
        </div>
      ) : (
        marker && (
          <div className="vs-marker-details">
            <span>
              {owner?.data.name ?? t("Removed scene")} ·{" "}
              {t("Frame {frame}", { frame: marker.localFrame })}
              {placed && " · " + formatTimecode(placed.frame, project.fps)}
            </span>
            <input
              key={marker.id + ":" + (marker.label ?? "")}
              aria-label={t("Marker label")}
              placeholder={t("Marker label")}
              disabled={!canEdit}
              maxLength={240}
              defaultValue={marker.label ?? ""}
              onBlur={(e) => {
                const label = e.currentTarget.value.trim();
                if (label === (marker.label ?? "")) return;
                change(marker.id, (current) => {
                  const { label: old, ...rest } = current;
                  return label ? { ...rest, label } : rest;
                });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
            <button disabled={!canEdit} onClick={() => choosePlacement(frame, marker.id)}>
              {t("Move to playhead")}
            </button>
            <button
              disabled={!canEdit}
              aria-label={t("Delete marker")}
              title={t("Delete marker")}
              onClick={() => {
                change(marker.id, () => null);
                select(undefined);
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        )
      )}
    </>
  );
}
