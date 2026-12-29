"use client";
import { useI18n } from "./i18n.js";
import { I18nProvider, LocaleSwitcher, type LocaleProps } from "./i18n.js";

import React, { useEffect, useState } from "react";
import { PresentationPlayer, type SceneOptions } from "@prompthon/promeo-player";
import {
  renderingAssets,
  projectData,
  type VideoDocument,
  type AssetRef,
} from "@prompthon/promeo-contracts";
import type { RendererRegistry } from "@prompthon/promeo-renderer";
import { jsonRequest } from "./transport.js";
import { resolveAssetUrls } from "./asset-urls.js";
import { PromeoBrand } from "./brand.js";
export function PlaybackPage(
  props: Parameters<typeof PlaybackContent>[0] & LocaleProps,
) {
  return (
    <I18nProvider {...props}>
      <PlaybackContent {...props} />
    </I18nProvider>
  );
}
function PlaybackContent({
  projectId,
  base = "",
  draft = false,
  interactiveStops,
  registry,
  sceneHost, renderBlock, onComplete, progressStore, progressScope, progressSync, onProgressError,
}: SceneOptions & {
  projectId: string;
  base?: string;
  draft?: boolean;
  interactiveStops?: boolean;
  registry?: RendererRegistry;
}) {
  const { t: tr } = useI18n();

  const [data, setData] = useState<VideoDocument | null>(null),
    [urls, setUrls] = useState<Record<string, string>>({}),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      stopped = false,
      generation = 0;
    const path = `${base}/api/community/video-playback/${projectId}`,
      query = draft ? "?draft=true" : "";
    const load = async () => {
      if (stopped) return;
      const current = ++generation;
      try {
        const result = await jsonRequest<{ document: VideoDocument }>(
            `${path}${query}`,
          ),
          urls = await resolveAssetUrls(
            renderingAssets(result.document.graph),
            async (a) => {
              const access = await jsonRequest<{ url: string }>(
                `${path}/assets/${a.id}?version=${a.version}${draft ? "&draft=true" : ""}`,
              );
              return access.url;
            },
            () => active && !stopped && current === generation,
          );
        if (urls && active && !stopped && current === generation) {
          setData(result.document);
          setUrls(urls);
          setError("");
        }
      } catch (e) {
        if (active && !stopped && current === generation) {
          setError((e as Error).message);
          setData(null);
          setUrls({});
        }
      }
    };
    void load();
    const source = new EventSource(`${path}/events${query}`, {
      withCredentials: true,
    });
    source.addEventListener("project", () => void load());
    source.addEventListener("revoked", () => {
      stopped = true;
      generation++;
      setData(null);
      setUrls({});
      setError("此播放链接已关闭或需要 Team 权限。");
      source.close();
    });
    const timer = setInterval(() => void load(), 240000);
    return () => {
      active = false;
      generation++;
      source.close();
      clearInterval(timer);
    };
  }, [projectId, base, draft]);
  return (
    <div className="vs-player-page">
      <div className="vs-player-shell">
        <header className="vs-player-brand">
          <PromeoBrand />
          <LocaleSwitcher />
        </header>
        {error ? (
          <p role="alert">{tr(error)}</p>
        ) : data ? (
          <>
            <h1>{projectData(data.graph).name}</h1>
            <PresentationPlayer
              document={data}
              sceneHost={sceneHost} renderBlock={renderBlock} onComplete={onComplete}
              progressStore={draft ? false : progressStore} progressScope={progressScope}
              progressSync={progressSync} onProgressError={onProgressError}
              interactiveStops={interactiveStops}
              sectionLabels={{ previous: tr("Previous"), next: tr("Next") }}
              resolveAsset={(a) => urls[`${a.id}@${a.version}`] ?? ""}
              registry={registry}
            />
            <p>
              {tr("PROMPTHON · 版本")} {data.graph.revision}{" "}
              {tr("· JSON 即时播放")}
            </p>
          </>
        ) : (
          <p>{tr("载入视频…")}</p>
        )}
      </div>
    </div>
  );
}
