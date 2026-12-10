import type {
  AssetRef,
  AssetAccess,
  VideoDocument,
  VideoSnapshot,
  VideoChange,
  Publication,
  RendererRef,
} from "@prompthon/promeo-contracts";
export type StudioLocale = "zh-CN" | "en";
export type StorageBinding =
  | { kind: "local" }
  | { kind: "s3"; profileId: string }
  | { kind: "prompthon"; connectionId: string };
export interface S3Profile {
  id: string;
  name: string;
  region: string;
  bucket: string;
  prefix: string;
  profile?: string;
}
export interface StudioCapabilities {
  teamCollaboration: boolean;
  publication: boolean;
  history: boolean;
  localPaths: boolean;
  rendererRegistration: boolean;
}
export interface ProjectSummary {
  id: string;
  name: string;
  revision: number;
  binding: StorageBinding;
  updatedAt: string;
  scope: string;
}
export interface Revision {
  revision: number;
  actorId: string;
  createdAt: string;
}
export interface ProjectStore {
  list(): Promise<{ items: ProjectSummary[] }>;
  create(input: {
    name: string;
    binding: StorageBinding;
    document?: VideoDocument;
    requestId?: string;
    staging?: boolean;
  }): Promise<VideoSnapshot>;
  get(projectId: string): Promise<VideoSnapshot>;
  apply(
    projectId: string,
    change: VideoChange,
    context?: { intent?: "undo" | "redo" },
  ): Promise<VideoSnapshot>;
  history(projectId: string): Promise<{ items: Revision[] }>;
  restore(
    projectId: string,
    revision: number,
    expectedRevision: number,
    requestId?: string,
  ): Promise<VideoSnapshot>;
  watch(
    projectId: string,
    update: (s: VideoSnapshot) => void,
    error: (e: Error) => void,
  ): () => void;
}
export interface AssetItem {
  asset: AssetRef;
  category: string;
  revision: number;
  origin?: string;
  policy?: "reference" | "copy";
}
export interface AssetStore {
  list(projectId: string, query?: string): Promise<{ items: AssetItem[] }>;
  importFile(
    projectId: string,
    file: File,
    category?: string,
  ): Promise<AssetRef>;
  access(projectId: string, asset: AssetRef): Promise<AssetAccess>;
  importPath?(
    projectId: string,
    input: {
      path: string;
      policy: "reference" | "copy";
      category?: string;
      requestId?: string;
    },
  ): Promise<AssetRef>;
  relink?(projectId: string, asset: AssetRef, path: string): Promise<AssetRef>;
}
export type ExportStatus =
  | "queued"
  | "rendering"
  | "completed"
  | "failed"
  | "cancelled";
export interface ExportJob {
  id: string;
  projectId: string;
  revision: number;
  status: ExportStatus;
  progress: number;
  message?: string;
  error?: string;
  downloadUrl?: string;
  cloudStatus: "not-required" | "pending" | "uploading" | "saved" | "failed";
  cloudAsset?: AssetRef;
  cloudError?: string;
}
export interface ExportService {
  create(projectId: string, document: VideoDocument): Promise<ExportJob>;
  get(jobId: string): Promise<ExportJob>;
  cancel(jobId: string): Promise<ExportJob>;
  retryUpload(jobId: string): Promise<ExportJob>;
}
export interface StudioHost {
  /** Unique to the backing workspace, account and project binding. Never a fabricated Team. */
  scope: string;
  label: string;
  projectUrl?: string;
  capabilities: StudioCapabilities;
  projects: ProjectStore;
  assets: AssetStore;
  exports?: ExportService;
  publish?: (
    projectId: string,
    publication: Publication,
    revision: number,
  ) => Promise<VideoSnapshot>;
  registerRenderer?: (
    projectId: string,
    ref: RendererRef,
    asset: AssetRef,
    manifest: { protocol: 1; entry: string; description: string },
  ) => Promise<RendererRef>;
}
export interface LocalWorkspaceInfo {
  id: string;
  directory: string;
  platform: string;
  profiles: S3Profile[];
  connections: Array<{
    id: string;
    origin: string;
    issuer: string;
    clientId: string;
    redirect: string;
    actorId?: string;
    personalTeamId?: string;
    expiresAt?: number;
    connected: boolean;
  }>;
}
