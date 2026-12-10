import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import type { VideoDocument, VideoIssue } from "@prompthon/promeo-contracts";
import { projectLayerOrder, reorderLayer, type LayerDrop } from "./layer-order.js";

interface Sorting {
  source: string;
  drop?: LayerDrop;
  offset?: number;
}

type StartPointer = (move: (event: globalThis.PointerEvent) => void, finish: () => void, cancel?: () => void) => void;

export function useLayerSort(
  layers: VideoIssue[],
  parents: ReadonlyMap<string, string>,
  scroll: RefObject<HTMLDivElement | null>,
  rowHeight: number,
  startPointer: StartPointer,
  readDocument: () => VideoDocument,
  onEdit: (document: VideoDocument) => void,
) {
  const rows = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<Sorting | null>(null);
  const preview = useMemo(
    () => state?.drop ? projectLayerOrder(layers, parents, state.drop) : layers,
    [layers, parents, state?.drop],
  );
  const positions = useMemo(() => new Map(preview.map((layer, index) => [layer.id, index])), [preview]);
  const siblings = (id: string, items = layers) => items.filter(layer => parents.get(layer.id) === parents.get(id));
  const commit = (drop?: LayerDrop) => {
    setState(null);
    if (!drop) return;
    const current = readDocument();
    const next = reorderLayer(current, drop);
    if (next !== current) onEdit(next);
  };

  const start = (event: PointerEvent<HTMLButtonElement>, source: string) => {
    if (event.button !== 0 || !scroll.current || siblings(source).length < 2) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    const scroller = scroll.current;
    const origin = event.clientY;
    const initialScroll = scroller.scrollTop;
    const pointerId = event.pointerId;
    const parent = parents.get(source);
    let drop: LayerDrop | undefined;
    let started = false;
    startPointer(move => {
      if (move.pointerId !== pointerId || !rows.current) return;
      started ||= Math.abs(move.clientY - origin) >= 4;
      if (!started) return;
      const bounds = scroller.getBoundingClientRect();
      const inside = move.clientX >= bounds.left && move.clientX < bounds.right &&
        move.clientY >= bounds.top && move.clientY < bounds.bottom;
      const y = move.clientY - rows.current.getBoundingClientRect().top;
      const ordinal = Math.floor(y / rowHeight);
      const target = inside ? layers[ordinal]?.id : undefined;
      drop = target && target !== source && parents.get(target) === parent
        ? { source, target, side: y / rowHeight - ordinal < 0.5 ? "before" : "after" }
        : undefined;
      setState({ source, drop, offset: move.clientY - origin + scroller.scrollTop - initialScroll });
    }, () => commit(drop), () => setState(null));
  };

  const keyboard = (event: KeyboardEvent<HTMLButtonElement>, source: string) => {
    if (![" ", "Enter", "Escape", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    if (state?.offset !== undefined) return;
    const picked = state?.source === source;
    if (!picked && ![" ", "Enter"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") setState(null);
    else if (event.key === " " || event.key === "Enter") {
      if (event.repeat) return;
      if (picked) commit(state.drop);
      else setState({ source });
    } else {
      const items = siblings(source, preview);
      const direction = event.key === "ArrowUp" ? -1 : 1;
      const target = items[items.findIndex(layer => layer.id === source) + direction];
      if (target) setState({ source, drop: { source, target: target.id, side: direction < 0 ? "before" : "after" } });
    }
  };

  return {
    rows,
    state,
    start,
    keyboard,
    cancelKeyboard: () => { if (state?.offset === undefined) setState(null); },
    canMove: (id: string) => siblings(id).length > 1,
    offset: (id: string, index: number) =>
      (state?.source === id ? state.offset : undefined) ?? ((positions.get(id) ?? index) - index) * rowHeight,
    insertion: state && preview !== layers ? positions.get(state.source)! * rowHeight : undefined,
    position: state ? siblings(state.source, preview).findIndex(layer => layer.id === state.source) + 1 : undefined,
    count: state ? siblings(state.source).length : 0,
  };
}
