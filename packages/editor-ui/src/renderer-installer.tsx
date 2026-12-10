import { useI18n } from "./i18n.js";
import React, { useRef, useState } from "react";
import {
  segments,
  type VideoDocument,
  type RendererRef,
} from "@prompthon/promeo-contracts";
import {
  missingRenderers,
  type RendererRegistry,
} from "@prompthon/promeo-renderer";
import type { StudioTransport } from "./transport.js";

export function RendererInstaller({
  document,
  transport,
  registry,
}: {
  document: VideoDocument;
  transport?: StudioTransport;
  registry?: RendererRegistry;
}) {
  const { t: tr } = useI18n();

  const required = [
    ...new Map(
      segments(document.graph)
        .map((s) => s.data.renderer)
        .filter((r) => r.id !== "prompthon.standard")
        .map((r) => [`${r.id}@${r.version}`, r]),
    ).values(),
  ];
  const [entry, setEntry] = useState("dist/index.js"),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false),
    selected = useRef<RendererRef | null>(null),
    input = useRef<HTMLInputElement>(null);
  if (!required.length) return null;
  const absent = missingRenderers(document, registry);
  const register = async (file: File) => {
    if (!transport || !selected.current) return;
    setBusy(true);
    setStatus("上传渲染扩展…");
    try {
      const ref = selected.current,
        asset = await transport.upload(file, "renderer");
      await transport.registerRenderer(ref, asset, {
        protocol: 1,
        entry,
        description: `${ref.id}@${ref.version} · Team renderer artifact`,
      });
      setStatus(`已登记 ${ref.id}@${ref.version}；同版本内容不可替换。`);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <details>
      <summary>{tr("渲染扩展版本")}</summary>
      <p className="vs-muted">
        {" "}
        {tr(
          "前端与消费端须安装匹配的扩展。登记文件用于固定发布版本，服务端不会执行上传的源码。",
        )}{" "}
      </p>
      <label className="vs-field">
        <span>{tr("扩展入口")}</span>
        <input
          aria-label={tr("扩展入口")}
          value={entry}
          onChange={(e) => setEntry(e.target.value)}
        />
      </label>
      <input
        hidden
        ref={input}
        type="file"
        accept=".tgz,.zip,.js,.mjs"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void register(file);
          e.target.value = "";
        }}
      />
      {required.map((ref) => {
        const key = `${ref.id}@${ref.version}`;
        return (
          <div className="vs-row" key={key}>
            <code>{key}</code>
            <small>
              {absent.includes(key)
                ? tr("当前网页未安装")
                : tr("当前网页已安装")}
            </small>
            <button
              disabled={!transport || busy}
              onClick={() => {
                selected.current = ref;
                input.current?.click();
              }}
            >
              {" "}
              {tr("上传并登记扩展包")}{" "}
            </button>
          </div>
        );
      })}
      {status && <p role="status">{tr(status)}</p>}
    </details>
  );
}
