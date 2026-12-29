import React from "react";
import {
  captureModes,
  revealModes,
  submissionModes,
  resolvePolicy,
  id,
  choiceKinds,
  type CapturePolicy,
  type CaptureField,
  type Json,
} from "@prompthon/promeo-contracts";

const titles = {
  capture: ["归档", "Collection"],
  reveal: ["答案揭晓", "Reveal answers"],
  resubmission: ["重复提交", "Repeat submissions"],
};
const values = {
  capture: captureModes,
  reveal: revealModes,
  resubmission: submissionModes,
};
const labels = {
  Inherit: ["跟随项目", "Project default"],
  Local: ["本地练习", "Local practice"],
  Anonymous: ["匿名收集", "Anonymous"],
  Identified: ["实名收集", "Signed in"],
  Never: ["不揭晓", "Never"],
  OnPageComplete: ["本页完成", "Page completion"],
  OnProjectComplete: ["全部完成", "Project completion"],
  Once: ["仅一次", "Once"],
  Multiple: ["允许重复", "Allow repeats"],
};

export function PolicySettings({
  defaults,
  field,
  onChange,
  zh,
}: {
  defaults: CapturePolicy;
  field?: CaptureField;
  zh: boolean;
  onChange: (policy: CaptureField["overrides"]) => void;
}) {
  const lang = zh ? 0 : 1;
  const inherited = field ? resolvePolicy(defaults, field) : defaults;
  return (
    <div style={{ display: "grid", gap: 8, marginBlock: 10 }}>
      {(Object.keys(values) as (keyof CapturePolicy)[]).map((key) => {
        const value = field
          ? (field.overrides[key] ?? "Inherit")
          : defaults[key];
        return (
          <label key={key} className="vs-field">
            <span>{titles[key][lang]}</span>
            <select
              value={value}
              disabled={key === "resubmission" && inherited.capture === "Local"}
              onChange={(event) =>
                onChange({
                  ...field?.overrides,
                  [key]: event.currentTarget.value,
                })
              }
            >
              {field && (
                <option value="Inherit">
                  {labels.Inherit[lang]} · {labels[defaults[key]][lang]}
                </option>
              )}
              {values[key].map((option) => (
                <option value={option} key={option}>
                  {labels[option][lang]}
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </div>
  );
}

const readLabel = (v: Json, zh: boolean) =>
  typeof v === "string"
    ? v
    : v && typeof v === "object" && !Array.isArray(v)
      ? String(v[zh ? "zh" : "en"] ?? v.default ?? "")
      : "";

export function CaptureSettings({
  kind,
  field,
  defaults,
  onChange,
  zh,
}: {
  kind: string;
  field: CaptureField;
  defaults: CapturePolicy;
  zh: boolean;
  onChange: (field: CaptureField) => void;
}) {
  const yesNo = kind === "survey_yes_no";
  const multiple = kind.endsWith("multi_choice");
  const { optionOrder, optionsById } = field;
  const correct = field.answerKey?.correctOptionIds ?? [];
  const update = (patch: Partial<CaptureField>) =>
    onChange({ ...field, ...patch });
  const toggle = (key: string) => {
    const selected = correct.includes(key)
      ? correct.filter((k) => k !== key)
      : multiple
        ? [...correct, key]
        : [key];
    const next = { ...field };
    if (selected.length) next.answerKey = { correctOptionIds: selected };
    else delete next.answerKey;
    onChange(next);
  };
  const move = (i: number, delta: number) => {
    const order = [...optionOrder];
    order.splice(i + delta, 0, ...order.splice(i, 1));
    update({ optionOrder: order });
  };
  return (
    <>
      {choiceKinds.has(kind) ? (
        <fieldset
          style={{ minWidth: 0, border: "none", padding: 0, margin: "12px 0" }}
        >
          <legend>
            {zh
              ? "勾选正确答案（调查题可留空）"
              : "Mark correct answers (optional for polls)"}
          </legend>
          {optionOrder.map((key, i) => {
            const label = readLabel(optionsById[key], zh);
            return (
              <div
                key={key}
                className="vs-row"
                style={{ flexWrap: "nowrap", marginBlock: 6 }}
              >
                <input
                  type="checkbox"
                  aria-label={(zh ? "正确答案 " : "Correct answer ") + label}
                  checked={correct.includes(key)}
                  onChange={() => toggle(key)}
                />
                {yesNo ? (
                  <span>{label}</span>
                ) : (
                  <>
                    <input
                      aria-label={(zh ? "选项 " : "Option ") + (i + 1)}
                      style={{ minWidth: 0, flex: 1 }}
                      value={label}
                      onChange={(e) =>
                        update({
                          optionsById: {
                            ...optionsById,
                            [key]: e.currentTarget.value,
                          },
                        })
                      }
                    />
                    <button
                      type="button"
                      aria-label={zh ? "上移选项" : "Move option up"}
                      disabled={!i}
                      onClick={() => move(i, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={zh ? "下移选项" : "Move option down"}
                      disabled={i === optionOrder.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label={zh ? "移除选项" : "Remove option"}
                      disabled={
                        optionOrder.length <= 2 || correct.includes(key)
                      }
                      onClick={() => {
                        const next = { ...optionsById };
                        delete next[key];
                        update({
                          optionsById: next,
                          optionOrder: optionOrder.filter((k) => k !== key),
                        });
                      }}
                    >
                      ×
                    </button>
                  </>
                )}
              </div>
            );
          })}
          {!yesNo && (
            <button
              type="button"
              onClick={() => {
                const key = id();
                update({
                  optionsById: { ...optionsById, [key]: "" },
                  optionOrder: [...optionOrder, key],
                });
              }}
            >
              {zh ? "+ 添加选项" : "+ Add option"}
            </button>
          )}
        </fieldset>
      ) : (
        <label className="vs-field">
          <span>{zh ? "参考答案（可选）" : "Reference answer (optional)"}</span>
          <textarea
            value={field.referenceAnswer ?? ""}
            onChange={(e) => update({ referenceAnswer: e.target.value })}
          />
        </label>
      )}
      <PolicySettings
        defaults={defaults}
        field={field}
        zh={zh}
        onChange={(overrides) => update({ overrides })}
      />
    </>
  );
}
