import {
  clone,
  referencedAssets,
  diffGraph,
  type VideoDocument,
  type AssetRef,
  type VideoChange,
} from "@prompthon/promeo-contracts";
import type { StudioHost, StorageBinding } from "@prompthon/promeo-studio-core";
import { persist, stored } from "./storage.js";
/** Materialize first; source identity and data are never changed by a destination failure. */
export async function saveProjectCopy(
  document: VideoDocument,
  name: string,
  binding: StorageBinding,
  target: StudioHost,
  source?: StudioHost,
) {
  for (const asset of referencedAssets(document.graph)) {
    const staged = `staged:${target.scope}:asset:${asset.id}@${asset.version}`;
    if (source) {
      const response = await fetch(
        (await source.assets.access(document.projectId, asset)).url,
      );
      if (!response.ok) throw new Error(`Asset unavailable: ${asset.name}`);
      await persist(staged, await response.blob());
    }
    if (!(await stored<Blob>(staged)))
      throw new Error(`Asset missing: ${asset.name}`);
    const blob = (await stored<Blob>(staged))!;
    const hash = Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
      ),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
    if (blob.size !== asset.size || hash !== asset.sha256)
      throw new Error(`Asset checksum mismatch: ${asset.name}`);
  }
  const fingerprint = Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(document)),
      ),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  const cacheKey = `copy:${target.scope}:${document.projectId}:${name}:${JSON.stringify(binding)}:${fingerprint}`;
  const retained = await stored<{
    requestId: string;
    created?: Awaited<ReturnType<StudioHost["projects"]["create"]>>;
    refs: Array<[string, AssetRef]>;
    change?: VideoChange;
  }>(cacheKey);
  const requestId = retained?.requestId ?? crypto.randomUUID();
  await persist(cacheKey, { ...retained, requestId });
  const created =
      retained?.created ??
      (await target.projects.create({
        name,
        binding,
        requestId,
        staging: true,
      })),
    id = created.document.projectId,
    refs = new Map<string, AssetRef>(retained?.refs);
  await persist(cacheKey, {
    requestId,
    created,
    refs: [...refs],
    change: retained?.change,
  });
  for (const asset of referencedAssets(document.graph)) {
    const key = `${asset.id}@${asset.version}`;
    if (refs.has(key)) continue;
    const blob = await stored<Blob>(`staged:${target.scope}:asset:${key}`);
    const uploaded = await target.assets.importFile(
      id,
      new File([blob!], asset.name, { type: asset.mimeType }),
      asset.category ?? "media",
    );
    if (uploaded.sha256 !== asset.sha256 || uploaded.size !== asset.size)
      throw new Error(`Asset checksum mismatch: ${asset.name}`);
    refs.set(key, uploaded);
    await persist(cacheKey, {
      requestId,
      created,
      refs: [...refs],
      change: retained?.change,
    });
  }
  const walk = (value: any): any => {
    if (!value || typeof value !== "object") return value;
    if (
      typeof value.id === "string" &&
      typeof value.version === "string" &&
      typeof value.sha256 === "string"
    )
      return refs.get(`${value.id}@${value.version}`) ?? value;
    return Array.isArray(value)
      ? value.map(walk)
      : Object.fromEntries(
          Object.entries(value).map(([key, v]) => [key, walk(v)]),
        );
  };
  const next = walk(clone(document)) as VideoDocument,
    root = next.graph.rootIssueId,
    destinationRoot = created.document.graph.rootIssueId;
  next.projectId = id;
  next.teamId = created.document.teamId;
  next.graph.applicationId = created.document.graph.applicationId;
  next.graph.rootIssueId = destinationRoot;
  next.graph.issues = next.graph.issues.map((i) =>
    i.id === root
      ? {
          ...i,
          id: destinationRoot,
          path: destinationRoot,
          title: name,
          metadata: {
            ...i.metadata,
            video: { ...(i.metadata.video as object), name },
          },
        }
      : i,
  );
  next.graph.edges = next.graph.edges.map((e) => ({
    ...e,
    dependentId: e.dependentId === root ? destinationRoot : e.dependentId,
  }));
  const change =
    retained?.change ?? diffGraph(created.document.graph, next.graph);
  await persist(cacheKey, { requestId, created, refs: [...refs], change });
  const result = await target.projects.apply(id, change);
  await persist(cacheKey, undefined);
  return result;
}
