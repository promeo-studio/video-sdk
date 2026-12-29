import React, { useEffect, useState } from "react";
import {
  captureAddress,
  type CaptureDefinition,
  type Json,
} from "@prompthon/promeo-contracts";
import { jsonRequest } from "./transport.js";

type Change = {
  item: CaptureDefinition;
  previous?: CaptureDefinition;
  decision: "merge" | "split" | "review";
  reason: string;
  source: string;
};
export type Review = {
  id: string;
  fingerprint: string;
  changes: Change[];
  version: number;
  revision: number;
  requestId: string;
  decisions: Record<string, "merge" | "split">;
};
function label(v: Json | undefined, zh: boolean): string {
  if (Array.isArray(v))
    return v.map((x) => label(x, zh)).join(zh ? "、" : ", ");
  if (v && typeof v === "object")
    return String(
      v[zh ? "zh" : "en"] ?? v.default ?? Object.values(v)[0] ?? "",
    );
  return String(v ?? "");
}
export function CaptureReview({
  review,
  update,
  zh,
}: {
  review: Review;
  update: (r: Review) => void;
  zh: boolean;
}) {
  const t = (a: string, b: string) => (zh ? a : b);
  const describe = (d: CaptureDefinition) =>
    [
      label(d.prompt, zh),
      ...d.optionOrder.map((k) => label(d.optionsById[k], zh)),
    ].join(" · ");
  const count = review.changes.filter((c) => c.decision === "review").length;
  return (
    <section>
      <h3>
        {t("逐题核对", "Question review")} · {review.changes.length}
      </h3>
      <p>
        {t("需确认", "Needs confirmation")} {count} ·{" "}
        {t("保留统计", "Carry forward")}{" "}
        {review.changes.filter((c) => c.decision === "merge").length}
      </p>
      {review.changes.map(({ item, previous, decision, reason, source }) => {
        const key = captureAddress(item.instancePath, item.questionId);
        return (
          <details
            key={key}
            open={
              decision === "review" ||
              (!!previous && previous.capture !== item.capture)
            }
            style={{ marginBlock: 12 }}
          >
            <summary>
              {label(item.prompt, zh)} ·{" "}
              {decision === "review"
                ? t("请确认", "Review")
                : decision === "merge"
                  ? t("延续", "Merge")
                  : t("分开", "Split")}
            </summary>
            {previous && (
              <p>
                {t("上版", "Before")} · {describe(previous)} ({previous.capture}
                )
              </p>
            )}
            <p>
              {t("本版", "After")} · {describe(item)} ({item.capture})
            </p>
            <p>
              {source === "ai" ? "AI · " : ""}
              {reason}
            </p>
            {decision === "review" && (
              <div className="vs-row">
                {(["merge", "split"] as const).map((value) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={review.decisions[key] === value}
                    className={
                      review.decisions[key] === value ? "vs-primary" : ""
                    }
                    onClick={() =>
                      update({
                        ...review,
                        decisions: { ...review.decisions, [key]: value },
                      })
                    }
                  >
                    {value === "merge"
                      ? t("延续统计", "Keep results")
                      : t("分开统计", "Separate results")}
                  </button>
                ))}
              </div>
            )}
          </details>
        );
      })}
    </section>
  );
}
type Counts = { correct: number; graded: number };
type Report = {
  releases: Array<{ version: number; id: string; collecting: boolean }>;
  items: Array<{
    id: string;
    prompt: Json;
    questionId: string;
    instancePath: string[];
    effective: number;
    submissions: number;
    original: Counts;
    regraded: Counts & { incomparable: number };
    options: Array<{
      id: string;
      label: Json;
      selected: number;
      offered: number;
    }>;
    detail: Array<{
      id: string;
      version: number;
      mode: string;
      actorId?: string;
      at: string;
      value: Json;
      included: boolean;
      afterReveal: boolean;
      original: boolean | null;
      regraded: boolean | null;
      comparable: boolean;
    }>;
  }>;
};
export function CaptureResults({ path, zh }: { path: string; zh: boolean }) {
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState("");
  const [latest, setLatest] = useState(false);
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const t = (a: string, b: string) => (zh ? a : b);
  useEffect(() => {
    if (!open) return;
    let stale = false;
    setError("");
    setBusy(true);
    jsonRequest<Report>(path + "/capture-results?version=" + version)
      .then(
        (r) => {
          if (!stale) setReport(r);
        },
        (e) => {
          if (!stale) {
            setError(e.message);
            setReport(undefined);
          }
        },
      )
      .finally(() => {
        if (!stale) setBusy(false);
      });
    return () => {
      stale = true;
    };
  }, [path, version, reload, open]);
  return (
    <details
      style={{ marginBlock: 16 }}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>{t("结果与发布文件", "Results and releases")}</summary>
      {error && <p role="alert">{error}</p>}
      <button onClick={() => setReload((n) => n + 1)}>
        {t("刷新结果", "Refresh results")}
      </button>
      {busy && <p role="status">{t("正在读取结果…", "Loading results…")}</p>}
      {report && (
        <>
          {report.releases.map((r) => (
            <div key={r.id} className="vs-row">
              <a href={path + "/capture-package/" + r.id} download>
                {t("下载", "Download")} v{r.version} .promeo
              </a>
              <button
                onClick={async () => {
                  try {
                    await jsonRequest(path + "/capture-collection", {
                      releaseId: r.id,
                      collecting: !r.collecting,
                    });
                    setReload((n) => n + 1);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                {r.collecting
                  ? t("停止收集", "Close collection")
                  : t("恢复收集", "Reopen collection")}
              </button>
            </div>
          ))}
          <div className="vs-row" style={{ marginBlock: 12 }}>
            <select
              aria-label="Release"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
            >
              <option value="">{t("跨版本累计", "All releases")}</option>
              {report.releases.map((r) => (
                <option key={r.id} value={r.version}>
                  v{r.version}
                </option>
              ))}
            </select>
            <select
              aria-label="Grading"
              value={latest ? "latest" : "original"}
              onChange={(e) => setLatest(e.target.value === "latest")}
            >
              <option value="original">
                {t("作答时成绩", "Original grades")}
              </option>
              <option value="latest">
                {t("按最新答案重算", "Latest answer key")}
              </option>
            </select>
          </div>
          <p>
            {t(
              "每题默认统计每位答题人的最后一次有效回答。匿名记录按设备区分。",
              "Last valid response per question and participant. Anonymous entries are device-specific.",
            )}
          </p>
          {!busy &&
            report.items.map((q) => {
              const grade = latest ? q.regraded : q.original;
              return (
                <article
                  key={q.id}
                  style={{
                    borderTop: "1px solid currentColor",
                    paddingBlock: 12,
                  }}
                >
                  <b>{label(q.prompt, zh)}</b>{" "}
                  <small title={q.questionId}>· {q.id.slice(0, 8)}</small>
                  <p>
                    {q.effective} {t("份有效回答", "effective")} ·{" "}
                    {q.submissions} {t("次提交", "submissions")}
                    {!!grade.graded && (
                      <>
                        {" "}
                        · {t("答对", "Correct")} {grade.correct}/{grade.graded}
                      </>
                    )}
                    {latest && q.regraded.incomparable > 0 && (
                      <>
                        {" "}
                        · {t("无法重算", "Incomparable")}{" "}
                        {q.regraded.incomparable}
                      </>
                    )}
                  </p>
                  {q.options.map((o) => (
                    <div key={o.id}>
                      {label(o.label, zh)} · {o.selected}/{q.effective}{" "}
                      {q.effective
                        ? Math.round((100 * o.selected) / q.effective) + "%"
                        : "—"}
                      {o.offered !== q.effective && (
                        <>
                          {" "}
                          · {t("可见人数", "Offered")} {o.offered}
                        </>
                      )}
                    </div>
                  ))}
                  <details>
                    <summary>{t("历次提交", "History")}</summary>
                    {q.detail.map((row) => (
                      <p key={row.id}>
                        v{row.version} · {new Date(row.at).toLocaleString()} ·{" "}
                        {row.mode} {row.actorId ?? ""} · {label(row.value, zh)}
                        {row.included ? t(" · 已计入", " · Included") : ""}
                        {row.afterReveal
                          ? t(" · 揭晓后", " · After reveal")
                          : ""}
                        {row[latest ? "regraded" : "original"] == null
                          ? ""
                          : row[latest ? "regraded" : "original"]
                            ? " ✓"
                            : " ✗"}
                      </p>
                    ))}
                  </details>
                </article>
              );
            })}
        </>
      )}
    </details>
  );
}
