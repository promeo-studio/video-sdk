import type { EditorServices, StudioHost, StorageBinding } from "@prompthon/promeo-studio-core";
import type {
  AssetRef,
  VideoChange,
  Publication,
  RendererRef,
} from "@prompthon/promeo-contracts";
import {
  jsonRequest,
  VideoApiError,
  type StudioTransport,
} from "./transport.js";
/** Compatibility bridge. The empty legacy teamId is never serialized into a document. */
export class HostTransport implements StudioTransport {
  readonly teamId = "";
  constructor(
    readonly host: StudioHost,
    readonly projectId: string,
  ) {}
  get identity() {
    return this.host.scope;
  }
  get capabilities() {
    return this.host.capabilities;
  }
  get label() {
    return this.host.label;
  }
  get() {
    return this.host.projects.get(this.projectId);
  }
  apply(change: VideoChange, intent?: "undo" | "redo") {
    return this.host.projects.apply(this.projectId, change, { intent });
  }
  subscribe(
    update: Parameters<StudioTransport["subscribe"]>[0],
    error: Parameters<StudioTransport["subscribe"]>[1],
  ) {
    return this.host.projects.watch(this.projectId, update, error);
  }
  history() {
    return this.host.projects.history(this.projectId);
  }
  restore(revision: number, expected: number) {
    return this.host.projects.restore(this.projectId, revision, expected);
  }
  assetAccess(asset: AssetRef) {
    return this.host.assets.access(this.projectId, asset);
  }
  assets(query?: string) {
    return this.host.assets.list(this.projectId, query);
  }
  upload(file: File, category?: string) {
    return this.host.assets.importFile(this.projectId, file, category);
  }
  publish(publication: Publication, revision: number) {
    if (!this.host.publish)
      throw new Error("Publication is unavailable in this workspace.");
    return this.host.publish(this.projectId, publication, revision);
  }
  registerRenderer(
    ref: RendererRef,
    asset: AssetRef,
    manifest: { protocol: 1; entry: string; description: string },
  ) {
    if (!this.host.registerRenderer)
      throw new Error(
        "Install and register this renderer through the local CLI.",
      );
    return this.host.registerRenderer(this.projectId, ref, asset, manifest);
  }
}
export function createLocalHost(options: {
  base?: string;
  scope: string;
  binding?: StorageBinding;
  label?: string;
  projectUrl?: string;
}): StudioHost {
  const base = options.base ?? "",
    path = `${base}/api/video-local`,
    cloud = options.binding?.kind === "prompthon";
  const request = <T>(url: string, input?: unknown) =>
    jsonRequest<T>(`${path}/${url}`, input);
  return {
    scope: options.scope,
    projectUrl: options.projectUrl,
    label:
      options.label ??
      (cloud
        ? "Prompthon"
        : options.binding?.kind === "s3"
          ? "Own S3"
          : "Local workspace"),
    capabilities: {
      teamCollaboration: false,
      publication: cloud,
      history: true,
      localPaths: !options.binding || options.binding.kind === "local",
      rendererRegistration: cloud,
    },
    projects: {
      list: () => request("projects"),
      create: (input) => request("projects", input),
      get: (id) => request(`projects/${id}`),
      apply: (id, change, context) =>
        request(`projects/${id}/changes`, {
          ...change,
          ...(!cloud && context?.intent ? { localIntent: context.intent } : {}),
        }),
      history: (id) => request(`projects/${id}/history`),
      restore: (id, revision, expectedRevision, requestId) =>
        request(`projects/${id}/restore`, {
          revision,
          expectedRevision,
          requestId,
        }),
      watch: (id, update, error) => {
        const source = new EventSource(`${path}/projects/${id}/events`, {
          withCredentials: true,
        });
        source.addEventListener("project", (event) =>
          update(JSON.parse((event as MessageEvent).data)),
        );
        source.addEventListener("revoked", (event) => {
          source.close();
          const detail = JSON.parse((event as MessageEvent).data);
          error(new VideoApiError(detail, detail.status ?? 403));
        });
        return () => source.close();
      },
    },
    assets: {
      list: (id, query = "") =>
        request(`projects/${id}/assets?q=${encodeURIComponent(query)}`),
      access: (id, a) =>
        request(`projects/${id}/assets/${a.id}/${a.version}/access`),
      importPath: async (id, input) =>
        (
          await request<{ asset: AssetRef }>(
            `projects/${id}/assets/path`,
            input,
          )
        ).asset,
      relink: async (id, a, file) =>
        (
          await request<{ asset: AssetRef }>(
            `projects/${id}/assets/${a.id}/${a.version}/relink`,
            { path: file },
          )
        ).asset,
      importFile: async (id, file, category = "media") => {
        const response = await fetch(
            `${path}/projects/${id}/assets/upload?name=${encodeURIComponent(file.name)}&category=${encodeURIComponent(category)}`,
            {
              method: "POST",
              credentials: "include",
              headers: {
                "Content-Type": file.type || "application/octet-stream",
              },
              body: file,
              signal: AbortSignal.timeout(300000),
            },
          ),
          result = await response.json();
        if (!response.ok)
          throw new VideoApiError(result.error, response.status);
        return result.asset;
      },
    },
    exports: {
      create: (id, document) => request(`projects/${id}/exports`, { document }),
      get: (id) => request(`jobs/${id}`),
      cancel: (id) => request(`jobs/${id}/cancel`, {}),
      retryUpload: (id) => request(`jobs/${id}/upload`, {}),
    },
    ...(cloud
      ? {
          publish: (id: string, p: Publication, revision: number) =>
            request<any>(`projects/${id}/publish`, {
              requestId: crypto.randomUUID(),
              expectedVersion: p.version,
              expectedGraphRevision: revision,
              visibility: p.visibility,
              mode: p.mode,
            }),
        }
      : {}),
    ...(cloud
      ? {
          registerRenderer: (
            id: string,
            ref: RendererRef,
            asset: AssetRef,
            manifest: { protocol: 1; entry: string; description: string },
          ) =>
            request<RendererRef>(`projects/${id}/renderers`, {
              requestId: crypto.randomUUID(),
              ...ref,
              assetId: asset.id,
              uploadId: asset.version,
              manifest,
            }),
        }
      : {}),
  };
}

export function createLocalEditorServices(base = ""): EditorServices {
  const path = `${base}/api/video-local`;
  const request = <T>(url: string, input?: unknown) => jsonRequest<T>(`${path}/${url}`, input);
  return {
    audioLibrary: {
      list: () => request("sound-library"),
      add: input => request("sound-library", input),
      remove: id => request(`sound-library/${id}/remove`, {}),
      copy: (id, projectId) => request(`sound-library/${id}/copy`, { projectId }),
    },
    groups: {
      list: () => request("sequence-groups"),
      save: (value) => request("sequence-groups", value),
    },
    media: {
      tools: () => request("media-tools"),
      configure: (kind, modelPath) => request("media-tools", { kind, path: modelPath }),
      create: (project, input) => request(`projects/${project}/media-tasks`, input),
      get: async (project, id) => {
        const result = await request<Awaited<ReturnType<EditorServices["media"]["get"]>>>(`projects/${project}/media-tasks/${id}`);
        return result.proxyUrl ? { ...result, proxyUrl: base + result.proxyUrl } : result;
      },
      cancel: (project, id) => request(`projects/${project}/media-tasks/${id}/cancel`, {}),
    },
    export: (project, document, options) => request(`projects/${project}/exports`, { document, options }),
  };
}
