"use client";
import React, { useEffect, useId, useRef, useState } from "react";

import { createPortal } from "react-dom";
import { PlayerIcon } from "./player-icons.js";

export function PresentationSurface({style, children, ...props}: React.ComponentPropsWithRef<"div">) {
  return <div {...props} data-promeo-presentation-surface=""
    style={{...style, position: "relative", isolation: "isolate", containerType: "inline-size",
      display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center"}}>
    <div data-promeo-picture="" style={{ minWidth: 0 }}>{children}</div>
  </div>;
}

const directoryStyles = `
[data-promeo-page-directory][hidden]{display:none}
[data-promeo-page-directory]{box-sizing:border-box;padding:14px;color:var(--promeo-directory-text,#f4f4f5);background:var(--promeo-directory-bg,#212329);border:1px solid var(--promeo-directory-border,#5b5d66);overflow:auto;overscroll-behavior:contain;font:inherit;text-align:left;white-space:normal}
[data-promeo-page-directory][data-pinned]{grid-column:2;grid-row:1;align-self:stretch;min-height:0;contain:size;width:min(40cqi,clamp(196px,27cqi,320px));border:0;border-inline-start:1px solid var(--promeo-directory-border,#5b5d66);overflow-wrap:anywhere}
[data-promeo-page-directory] header{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px}
[data-promeo-page-directory] ol{list-style:none;display:grid;gap:5px;margin:0;padding:0}
[data-promeo-page-directory] button{cursor:pointer;font:inherit;padding:7px 10px;border:1px solid var(--promeo-directory-border,#5b5d66);border-radius:7px;color:inherit;background:transparent}
[data-promeo-page-directory] li button{width:100%;text-align:start}
[data-promeo-page-directory] li span:first-child{font-variant-numeric:tabular-nums;margin-inline-end:5px}
[data-promeo-page-directory] li button[data-has-progress]{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:baseline;gap:6px 7px;overflow-wrap:anywhere}
[data-promeo-page-directory] small{font-variant-numeric:tabular-nums;white-space:nowrap}
[data-page-progress]{grid-column:2/-1;height:3px;border-radius:4px;background:#ffffff21;overflow:hidden}
[data-page-progress]>i{display:block;height:100%;background:var(--accent,#83f3be);border-radius:inherit}
[data-promeo-page-directory] button:hover,[data-promeo-page-directory] [aria-current=page]{background:var(--promeo-directory-accent,#484b58)}
[data-promeo-page-directory] button:focus-visible{outline:2px solid currentColor;outline-offset:-2px}
`;

export type PresentationDirection = -1 | 1;
export type PresentationMoveKind = "step" | "page";
export interface PresentationPosition {
  page: number;
  build: number;
  auto: boolean;
}
interface Landing {
  page: number;
  build: number;
  /** Restore a prior build as a still rather than replaying it. */
  still: boolean;
}

/** Compute a move without changing the playback clock or the chosen hold time. */
export function navigatePresentation(
  position: PresentationPosition,
  buildsPerPage: readonly number[],
  kind: PresentationMoveKind,
  delta: PresentationDirection,
): Landing | null {
  const { page, build, auto } = position;
  const lastBuild = (buildsPerPage[page] ?? 1) - 1;
  if (kind === "step" && !auto) {
    const nextBuild = build + delta;
    if (nextBuild >= 0 && nextBuild <= lastBuild) {
      return { page, build: nextBuild, still: delta < 0 };
    }
  }
  const nextPage = page + delta;
  if (nextPage < 0 || nextPage >= buildsPerPage.length) return null;
  const reverseStep = kind === "step" && delta < 0 && !auto;
  return {
    page: nextPage,
    build: reverseStep ? Math.max(0, (buildsPerPage[nextPage] ?? 1) - 1) : 0,
    still: reverseStep,
  };
}

type ShortcutEvent = Pick<KeyboardEvent, "key"> & Partial<Pick<KeyboardEvent,
  "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "repeat" | "isComposing" | "defaultPrevented">>;

/** Interpret deck shortcuts without changing standard video playback controls. */
export function presentationShortcut(event: ShortcutEvent):
  { kind: PresentationMoveKind; direction: PresentationDirection } | null {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
      event.shiftKey || event.repeat || event.isComposing) return null;
  switch (event.key) {
    case "ArrowUp": case "PageUp": return { kind: "page", direction: -1 };
    case "ArrowDown": case "PageDown": return { kind: "page", direction: 1 };
    case "ArrowLeft": return { kind: "step", direction: -1 };
    case "ArrowRight": return { kind: "step", direction: 1 };
    default: return null;
  }
}

interface NavigationLabels {
  pages: string;
  steps: string;
  step: string;
  previousPage: string;
  nextPage: string;
  previousStep: string;
  nextStep: string;
  pageDirectory: string;
  openPageDirectory: string;
  closePageDirectory: string;
}
const defaults: NavigationLabels = {
  pages: "Pages", steps: "Animation steps", step: "Animation",
  previousPage: "Previous page", nextPage: "Next page",
  previousStep: "Previous step", nextStep: "Next step",
  pageDirectory: "Page directory", openPageDirectory: "Show pages", closePageDirectory: "Hide pages",
};

export interface PresentationNavigationProps {
  position: PresentationPosition;
  buildsPerPage: readonly number[];
  onMove: (kind: PresentationMoveKind, direction: PresentationDirection) => void;
  disabled?: boolean;
  /** Enable deck shortcuts for the active presentation in the browser. */
  keyboardShortcuts?: boolean;
  pageTitles?: readonly string[];
  pageProgress?: readonly number[];
  /** Dock the directory beside the picture in a PresentationSurface. */
  directorySurface?: HTMLElement | null;
  onSelectPage?: (page: number) => void;
  labels?: Partial<NavigationLabels>;
  className?: string;
  /** Merge the directory toggle with the page count and collapse duplicate step controls. */
  compact?: boolean;
  /** Leave edge animation buttons actionable when the player explains blocked moves. */
  reportBlockedSteps?: boolean;
}

/** Accessible, optional page and animation controls. Styling stays with the host. */
export function PresentationNavigation({
  position, buildsPerPage, onMove, disabled = false, keyboardShortcuts = false,
  pageTitles, pageProgress, directorySurface, onSelectPage, labels, className, compact = false, reportBlockedSteps = false,
}: PresentationNavigationProps) {
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const directoryId = useId();
  const directoryToggle = useRef<HTMLButtonElement>(null);
  const currentPage = useRef<HTMLButtonElement>(null);
  const hasDirectory = !!onSelectPage && !!pageTitles?.length;
  const directoryVisible = directoryOpen && hasDirectory;
  useEffect(() => {
    if (directoryVisible && directorySurface) currentPage.current?.scrollIntoView({ block: "nearest" });
  }, [directoryVisible, position.page, directorySurface]);
  const closeDirectory = () => {
    setDirectoryOpen(false);
    directoryToggle.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!keyboardShortcuts || disabled) return;
    const listener = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement &&
          (target.isContentEditable || target.closest("input, textarea, select, [role='textbox'], [role='slider'], [role='dialog']"))) return;
      if (directoryVisible && event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeDirectory();
        return;
      }
      const move = presentationShortcut(event);
      if (!move) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onMove(move.kind, move.direction);
    };
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, [keyboardShortcuts, disabled, onMove, directoryVisible]);
  const l = { ...defaults, ...labels };
  const directory = hasDirectory ? (
    <aside id={directoryId} hidden={!directoryVisible}
          aria-label={l.pageDirectory} data-promeo-page-directory="" data-pinned={directorySurface ? "" : undefined}>
          <style>{directoryStyles}</style>
          <header><strong>{l.pageDirectory}</strong>
            <button type="button" onClick={closeDirectory} aria-label={l.closePageDirectory}><PlayerIcon name="close" size={16}/></button>
          </header>
          <ol>
            {buildsPerPage.map((_, index) => {
              const percent = Math.max(0, Math.min(100, pageProgress?.[index] || 0));
              return <li key={index}>
                <button type="button" ref={index === position.page ? currentPage : null}
                  disabled={disabled} aria-current={index === position.page ? "page" : undefined}
                  data-has-progress={pageProgress ? "" : undefined} onClick={() => onSelectPage?.(index)}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <span>{pageTitles?.[index] || `${l.pages} ${index + 1}`}</span>
                  {pageProgress && <>
                    <small>{percent}%</small>
                    <i data-page-progress="" aria-hidden="true"><i style={{ width: percent + "%" }} /></i>
                  </>}
                </button>
              </li>;
            })}
          </ol>
        </aside>
  ) : null;
  return <NavigationButtons position={position} pageCount={buildsPerPage.length}
    stepCount={!compact || buildsPerPage.some(n => n > 1) ? buildsPerPage[position.page] : undefined}
    onMove={onMove} disabled={disabled} keyboardShortcuts={keyboardShortcuts}
    compact={compact} labels={l} className={className}
    canMove={(kind, delta) => (kind === "step" && reportBlockedSteps) || !!navigatePresentation(position, buildsPerPage, kind, delta)}
    directory={hasDirectory ? {
      id: directoryId, visible: directoryVisible, toggle: () => setDirectoryOpen(open => !open),
      close: closeDirectory, button: directoryToggle,
      panel: directorySurface ? createPortal(directory, directorySurface) : directory,
    } : undefined} />;
}

/** Shared controls only. Each player owns its shortcuts, directory and allowed moves. */
export function NavigationButtons({
  position, pageCount, stepCount, onMove, canMove, disabled, keyboardShortcuts, compact, labels, className, directory, showNextLabel,
}: Pick<PresentationNavigationProps, "position" | "onMove" | "disabled" | "keyboardShortcuts" | "compact" | "labels" | "className"> & {
  pageCount: number;
  stepCount?: number;
  showNextLabel?: boolean;
  canMove: (kind: PresentationMoveKind, delta: PresentationDirection) => boolean;
  directory?: {
    id: string;
    visible: boolean;
    toggle: () => void;
    close: () => void;
    button?: React.Ref<HTMLButtonElement>;
    panel?: React.ReactNode;
  };
}) {
  const l = { ...defaults, ...labels };
  const toggleLabel = directory?.visible ? l.closePageDirectory : l.openPageDirectory;
  const count = <span aria-live="polite" data-nav-indicator="page">{position.page + 1} / {pageCount}</span>;
  const toggle = directory && <button ref={directory.button} type="button" disabled={disabled}
    title={toggleLabel} aria-label={compact ? `${toggleLabel} · ${position.page + 1} / ${pageCount}` : undefined}
    aria-expanded={directory.visible} aria-controls={directory.visible || directory.panel ? directory.id : undefined} onClick={directory.toggle}>
    {compact ? <><PlayerIcon name="pages" size={17} />{count}</> : toggleLabel}
  </button>;
  function arrow(kind: PresentationMoveKind, delta: PresentationDirection) {
    const page = kind === "page";
    const prev = delta === -1;
    const label = page ? (prev ? l.previousPage : l.nextPage) : (prev ? l.previousStep : l.nextStep);
    const keys = page ? (prev ? "ArrowUp PageUp" : "ArrowDown PageDown") : (prev ? "ArrowLeft" : "ArrowRight");
    const icon = page ? (prev ? "arrowUp" : "arrowDown") : (prev ? "left" : "right");
    const key = page ? (prev ? "(↑ / Page Up)" : "(↓ / Page Down)") : (prev ? "←" : "→");
    const next = compact && showNextLabel && page && !prev;
    return <button type="button" data-next-page={next || undefined} aria-keyshortcuts={keyboardShortcuts ? keys : undefined}
      aria-label={compact ? label : undefined} title={compact ? label + (keyboardShortcuts ? " " + key : "") : undefined}
      disabled={disabled || !canMove(kind, delta)} onClick={() => onMove(kind, delta)}>
      {next && <span>{label}</span>}
      {compact ? <PlayerIcon name={icon} /> : label}
    </button>;
  }
  return (
    <div className={className} data-promeo-presentation-navigation=""
      onKeyDown={(event) => {
        if (directory?.visible && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          directory.close();
        }
      }}>
      <div role="group" aria-label={l.pages} data-nav-kind="page">
        {arrow("page", -1)}
        {compact && directory ? toggle : count}
        {arrow("page", 1)}
        {!compact && toggle}
        {directory?.panel}
      </div>
      {stepCount !== undefined && <div role="group" aria-label={l.steps} data-nav-kind="step">
        {arrow("step", -1)}
        {!position.auto && (compact || stepCount > 1) &&
          <span aria-live="polite" data-nav-indicator="step">{compact && <span>{l.step} </span>}{position.build + 1} / {stepCount}</span>}
        {arrow("step", 1)}
      </div>}
    </div>
  );
}
