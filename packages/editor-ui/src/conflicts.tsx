import { useI18n } from "./i18n.js";
import React from "react";
import type { VideoDocument } from "@prompthon/promeo-contracts";
export function ConflictReview({
  base,
  remote,
  local,
  detail,
}: {
  base: VideoDocument;
  remote: VideoDocument;
  local: VideoDocument;
  detail: unknown;
}) {
  const { t: tr } = useI18n();

  const conflicts = (detail as any)?.details?.conflicts as
    | Array<{
        issueId: string;
        path: string[];
        base: unknown;
        current: unknown;
        proposed: unknown;
      }>
    | undefined;
  const value = (v: unknown) =>
    typeof v === "string"
      ? v
      : v === null
        ? "（无 / 已删除）"
        : JSON.stringify(v, null, 2);
  return (
    <>
      {conflicts?.map((c, index) => (
        <div className="vs-conflict-field" key={index}>
          <b>
            {base.graph.issues.find((i) => i.id === c.issueId)?.title ??
              c.issueId}{" "}
            · {c.path.slice(-3).join(".") || tr("删除 / 编辑")}
          </b>
          <div className="vs-conflict-grid">
            {[
              ["基线", c.base],
              ["远端", c.current],
              ["本地", c.proposed],
            ].map(([name, v]) => (
              <div key={String(name)}>
                <small>{tr(String(name))}</small>
                <pre>{value(v)}</pre>
              </div>
            ))}
          </div>
        </div>
      ))}
      <details>
        <summary>{tr("完整恢复文档")}</summary>
        <div className="vs-conflict-grid">
          {[
            ["基线", base],
            ["远端", remote],
            ["本地", local],
          ].map(([name, v]) => (
            <div key={String(name)}>
              <b>{tr(String(name))}</b>
              <pre>{JSON.stringify(v, null, 2)}</pre>
            </div>
          ))}
        </div>
      </details>
    </>
  );
}
