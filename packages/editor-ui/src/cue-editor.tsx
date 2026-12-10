import { useI18n } from "./i18n.js";
import React from "react";
import { id, type SegmentData } from "@prompthon/promeo-contracts";
export function CueEditor({
  data,
  onChange,
}: {
  data: SegmentData;
  onChange: (patch: Partial<SegmentData>) => void;
}) {
  const { t: tr } = useI18n();

  const patch = (key: string, value: Record<string, unknown>) => {
    const before = data.cues[key]!,
      next = { ...before, ...value };
    if ("text" in value) delete next.words;
    else if (next.words) {
      const ratio =
        (next.endFrame - next.startFrame) /
        (before.endFrame - before.startFrame);
      next.words = Object.fromEntries(
        Object.entries(next.words).map(([id, w]) => {
          const startFrame = Math.max(
            next.startFrame,
            Math.min(
              next.endFrame - 1,
              Math.round(
                next.startFrame + (w.startFrame - before.startFrame) * ratio,
              ),
            ),
          );
          return [
            id,
            {
              ...w,
              startFrame,
              endFrame: Math.max(
                startFrame + 1,
                Math.min(
                  next.endFrame,
                  Math.round(
                    next.startFrame + (w.endFrame - before.startFrame) * ratio,
                  ),
                ),
              ),
            },
          ];
        }),
      );
    }
    onChange({ cues: { ...data.cues, [key]: next } });
  };
  return (
    <details open>
      <summary>{tr("字幕时间与脚本")}</summary>
      {Object.values(data.cues)
        .sort((a, b) => a.startFrame - b.startFrame)
        .map((c) => (
          <div className="vs-cue-editor" key={c.id}>
            <textarea
              aria-label={tr("字幕文本")}
              rows={2}
              value={c.text}
              onChange={(e) => patch(c.id, { text: e.target.value })}
            />
            <div className="vs-two">
              <label className="vs-field">
                <span>{tr("开始帧")}</span>
                <input
                  aria-label={tr("字幕开始帧")}
                  type="number"
                  min="0"
                  max={data.durationInFrames - 1}
                  value={c.startFrame}
                  onChange={(e) =>
                    patch(c.id, { startFrame: Number(e.target.value) })
                  }
                />
              </label>
              <label className="vs-field">
                <span>{tr("结束帧")}</span>
                <input
                  aria-label={tr("字幕结束帧")}
                  type="number"
                  min={c.startFrame + 1}
                  max={data.durationInFrames}
                  value={c.endFrame}
                  onChange={(e) =>
                    patch(c.id, { endFrame: Number(e.target.value) })
                  }
                />
              </label>
            </div>
            <button
              onClick={() => {
                const next = { ...data.cues };
                delete next[c.id];
                onChange({ cues: next });
              }}
            >
              {" "}
              {tr("删除这句")}{" "}
            </button>
          </div>
        ))}
      <button
        onClick={() => {
          const key = id(),
            end = Math.min(
              data.durationInFrames,
              Math.max(0, ...Object.values(data.cues).map((c) => c.endFrame)),
            );
          if (end >= data.durationInFrames) return;
          onChange({
            cues: {
              ...data.cues,
              [key]: {
                id: key,
                startFrame: end,
                endFrame: Math.min(data.durationInFrames, end + 30),
                text: "新字幕",
              },
            },
          });
        }}
      >
        {" "}
        {tr("添加一句")}{" "}
      </button>
    </details>
  );
}
