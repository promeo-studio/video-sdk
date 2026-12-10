import { useEffect, useState } from "react";
import type { AssetRef } from "@prompthon/promeo-contracts";
import type { EditorServices } from "@prompthon/promeo-studio-core";

const emptyUrls: Record<string, string> = Object.freeze({});

export function usePreviewProxies(
  service: EditorServices["media"] | undefined, projectId: string, assets: AssetRef[], quality: "full" | "half" | "quarter",
) {
  const [urls, setUrls] = useState<Record<string,string>>(emptyUrls);
  const [active, setActive] = useState(false);
  const [error, setError] = useState("");
  const key = assets.flatMap(a => a.mimeType.startsWith("video/") && Math.max(a.width ?? 0, a.height ?? 0) > 1080 && a.durationSeconds
    ? [`${a.id}@${a.version}:${a.sha256}`] : []).sort().join(",");
  useEffect(() => {
    setUrls(emptyUrls); setError(""); setActive(false);
    if (!service || quality === "full" || !key) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wake: (() => void) | undefined;
    const pause = () => new Promise<void>(resolve => { wake = resolve; timer = setTimeout(resolve, 900); });
    const candidates = [...new Map(assets.filter(a => key.includes(`${a.id}@${a.version}:${a.sha256}`))
      .map(a => [`${a.id}@${a.version}`,a])).values()];
    setActive(true);
    void (async () => {
      for (const asset of candidates) {
        if (!live) return;
        const requestId = `proxy-${quality}-${asset.id.slice(0,20)}-${asset.sha256}`.replace(/[^\w-]/g, "-");
        try {
          let job = await service.create(projectId, {
            requestId, operation: "proxy", amount: quality === "quarter" ? 0.25 : 0.5,
            range: { asset, sourceStart: 0, sourceDuration: asset.durationSeconds!, fps: 30 },
          });
          while (live && (job.status === "queued" || job.status === "running")) {
            await pause();
            if (live) job = await service.get(projectId, job.id);
          }
          if (live && job.status === "completed") {
            const result = job.proxyUrl?.startsWith("/api/") ? await service.get(projectId, job.id) : job;
            if (live && result.proxyUrl) setUrls(urls => ({ ...urls, [`${asset.id}@${asset.version}`]: result.proxyUrl! }));
          } else if (live && job.status === "failed") setError(job.error ?? "Preview proxy failed.");
        } catch (e) { if (live) setError((e as Error).message); }
      }
      if (live) setActive(false);
    })();
    return () => { live = false; clearTimeout(timer); wake?.(); };
  }, [service, projectId, quality, key]);
  return { urls: quality === "full" ? emptyUrls : urls, active, error };
}
