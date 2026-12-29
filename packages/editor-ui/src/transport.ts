import { stored, persist } from "./storage.js";
import type { StudioCapabilities } from "@prompthon/promeo-studio-core";
import {
  id,
  referencedAssets,
  type VideoChange,
  type VideoSnapshot,
  type VideoDocument,
  type AssetRef,
  type AssetAccess,
  type Publication,
  type RendererRef,
} from "@prompthon/promeo-contracts";
export class VideoApiError extends Error {
  constructor(
    readonly detail: {
      code: string;
      message: string;
      details?: unknown;
      retryable?: boolean;
    },
    readonly status: number,
  ) {
    super(detail.message);
  }
}
export interface CaptureApproval {id:string;fingerprint:string;decisions:Record<string,"merge"|"split">}
export interface StudioTransport {
  readonly capturePath?:string;
  capabilities?: StudioCapabilities;
  label?: string;
  identity: string;
  teamId: string;
  projectId: string;
  get(): Promise<VideoSnapshot>;
  apply(change: VideoChange, intent?: "undo" | "redo"): Promise<VideoSnapshot>;
  subscribe(
    onUpdate: (s: VideoSnapshot) => void,
    onRevoked: (e: Error) => void,
  ): () => void;
  history(): Promise<{
    items: Array<{ revision: number; actorId: string; createdAt: string }>;
  }>;
  restore(revision: number, expectedRevision: number): Promise<VideoSnapshot>;
  publish(publication: Publication, revision: number, review?:CaptureApproval, requestId?:string): Promise<VideoSnapshot>;
  assetAccess(asset: AssetRef): Promise<AssetAccess>;
  assets(query?: string): Promise<{
    items: Array<{ asset: AssetRef; category: string; revision: number }>;
  }>;
  upload(file: File, category?: string): Promise<AssetRef>;
  registerRenderer(
    ref: RendererRef,
    asset: AssetRef,
    manifest: { protocol: 1; entry: string; description: string },
  ): Promise<RendererRef>;
}
/** Defaults for the pre-host API only. New hosts always declare their capabilities. */
export function legacyTransportCapabilities(
  transport?: StudioTransport,
): StudioCapabilities {
  return (
    transport?.capabilities ??
    (transport
      ? {
          publication: true,
          teamCollaboration: true,
          history: true,
          localPaths: false,
          rendererRegistration: true,
        }
      : {
          publication: false,
          teamCollaboration: false,
          history: false,
          localPaths: false,
          rendererRegistration: false,
        })
  );
}
export async function jsonRequest<T>(
  url: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    method: body === undefined ? "GET" : "POST",
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal ?? AbortSignal.timeout(45000),
  });
  const result = await response.json().catch(() => ({
    error: {
      code: "video_response_invalid",
      message: `HTTP ${response.status}`,
    },
  }));
  if (!response.ok)
    throw new VideoApiError(
      result.error ?? {
        code: "video_request_failed",
        message: `HTTP ${response.status}`,
      },
      response.status,
    );
  return result as T;
}
export class CommunityTransport implements StudioTransport {
  readonly capabilities = {
    teamCollaboration: true,
    publication: true,
    history: true,
    localPaths: false,
    rendererRegistration: true,
  };
  readonly label = "Team workspace";
  constructor(
    readonly base: string,
    readonly identity: string,
    readonly teamId: string,
    readonly projectId: string,
  ) {}
  get path() {
    return `${this.base}/api/community/teams/${this.teamId}/video-projects/${this.projectId}`;
  }
  get() {
    return jsonRequest<VideoSnapshot>(this.path);
  }
  apply(change: VideoChange) {
    return jsonRequest<VideoSnapshot>(`${this.path}/changes`, change);
  }
  history() {
    return jsonRequest<{
      items: Array<{ revision: number; actorId: string; createdAt: string }>;
    }>(`${this.path}/history`);
  }
  restore(revision: number, expectedRevision: number) {
    return jsonRequest<VideoSnapshot>(`${this.path}/restore`, {
      requestId: id(),
      revision,
      expectedRevision,
    });
  }
  get capturePath(){return this.path}
  publish(p: Publication, revision: number, review?:CaptureApproval, requestId?:string) {
    return jsonRequest<VideoSnapshot>(`${this.path}/publish`, {
      requestId: requestId ?? id(),
      captureReview: review,
      expectedVersion: p.version,
      expectedGraphRevision: revision,
      visibility: p.visibility,
      mode: p.mode,
    });
  }
  subscribe(
    onUpdate: (s: VideoSnapshot) => void,
    onRevoked: (e: Error) => void,
  ) {
    const source = new EventSource(`${this.path}/events`, {
      withCredentials: true,
    });
    source.addEventListener("project", (e) =>
      onUpdate(JSON.parse((e as MessageEvent).data)),
    );
    source.addEventListener("revoked", (e) => {
      source.close();
      const error = JSON.parse((e as MessageEvent).data);
      onRevoked(new VideoApiError(error, 403));
    });
    return () => source.close();
  }
  assetAccess(a: AssetRef) {
    return jsonRequest<AssetAccess>(
      `${this.base}/api/community/teams/${this.teamId}/video-assets/${a.id}/access?version=${a.version}`,
    );
  }
  assets(query = "") {
    return jsonRequest<{
      items: Array<{ asset: AssetRef; category: string; revision: number }>;
    }>(
      `${this.base}/api/community/teams/${this.teamId}/video-assets?q=${encodeURIComponent(query)}`,
    );
  }
  registerRenderer(
    ref: RendererRef,
    asset: AssetRef,
    manifest: { protocol: 1; entry: string; description: string },
  ) {
    return jsonRequest<RendererRef>(
      `${this.base}/api/community/teams/${this.teamId}/video-assets/renderers`,
      {
        requestId: id(),
        ...ref,
        assetId: asset.id,
        uploadId: asset.version,
        manifest,
      },
    );
  }
  async upload(file: File, category = "media") {
    const bytes = await file.arrayBuffer(),
      hash = Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
    let mimeType =
      (/\.svg$/i.test(file.name)
        ? "image/svg+xml"
        : /\.(tgz|gz)$/i.test(file.name)
          ? "application/octet-stream"
          : /\.(js|mjs|ts|tsx|jsx)$/i.test(file.name)
            ? "text/plain"
            : /\.ttf$/i.test(file.name)
              ? "font/ttf"
              : /\.otf$/i.test(file.name)
                ? "font/otf"
                : file.type) ||
      (/\.json$/i.test(file.name)
        ? "application/json"
        : /\.woff2?$/i.test(file.name)
          ? `font/${file.name.endsWith("2") ? "woff2" : "woff"}`
          : /\.ttf$/i.test(file.name)
            ? "font/ttf"
            : "application/octet-stream");
    const media = await mediaInfo(file),
      key = `upload:${this.identity}:${this.teamId}:${hash}:${file.name}:${category}`,
      prior = await stored<any>(key),
      input = (prior?.mimeType === mimeType && prior?.size === file.size
        ? prior
        : undefined) ?? {
        requestId: id(),
        name: file.name,
        mimeType,
        size: file.size,
        sha256: hash,
        category,
        metadata: media,
      };
    await persist(key, input);
    const prepared = await jsonRequest<any>(
      `${this.base}/api/community/teams/${this.teamId}/video-assets/prepare`,
      input,
    );
    if (prepared.status !== "ready") {
      const data = new FormData();
      for (const [k, v] of Object.entries(prepared.target.fields))
        data.append(k, String(v));
      data.append("file", file);
      const uploaded = await fetch(prepared.target.url, {
        method: "POST",
        signal: AbortSignal.timeout(120000),
        body: data,
      });
      if (!uploaded.ok)
        throw new Error(`S3 上传失败 (${uploaded.status})；可以重新上传。`);
      return (
        await jsonRequest<{ asset: AssetRef }>(
          `${this.base}/api/community/teams/${this.teamId}/video-assets/${prepared.uploadId}/complete`,
          { requestId: id() },
        )
      ).asset;
    }
    return prepared.asset;
  }
}
export async function mediaInfo(
  file: File,
): Promise<{ durationSeconds?: number; width?: number; height?: number }> {
  if (file.type.startsWith("image/")) {
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) return {};
    const result = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return result;
  }
  if (!/^(audio|video)\//.test(file.type)) return {};
  return new Promise((resolve) => {
    const element = document.createElement(
        file.type.startsWith("video") ? "video" : "audio",
      ),
      url = URL.createObjectURL(file),
      timer = setTimeout(() => finish({}), 5000);
    const finish = (value: any) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      element.removeAttribute("src");
      resolve(value);
    };
    element.preload = "metadata";
    element.onloadedmetadata = () =>
      finish({
        ...(Number.isFinite(element.duration) && element.duration > 0
          ? { durationSeconds: element.duration }
          : {}),
        ...("videoWidth" in element && element.videoWidth
          ? {
              width: element.videoWidth,
              height: (element as HTMLVideoElement).videoHeight,
            }
          : {}),
      });
    element.onerror = () => finish({});
    element.src = url;
  });
}
export function localSnapshot(document: VideoDocument): VideoSnapshot {
  return {
    document,
    publication: {
      visibility: "team",
      mode: "snapshot",
      version: 1,
      publishedAt: null,
      publishedGraphRevision: null,
    },
    capabilities: { read: true, edit: true, publish: false },
    cursor: document.graph.revision,
  };
}
