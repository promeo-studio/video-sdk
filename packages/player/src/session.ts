import {
  readVideoArchive,
  createArchivePlayback,
  type PlayableVideoArchive,
} from "@prompthon/promeo-renderer/archive";

export type VideoArchiveSource = Blob | ArrayBuffer | Uint8Array;
export interface OpenedVideoArchive {
  readonly source: VideoArchiveSource;
  readonly playback: PlayableVideoArchive;
  readonly key: number;
}
export interface VideoArchiveState {
  readonly status: "idle" | "loading" | "ready" | "error";
  readonly source: VideoArchiveSource | null;
  readonly loaded: OpenedVideoArchive | null;
  readonly error: Error | null;
}

/** Owns one open package. Superseded reads never replace newer selections. */
export class VideoArchiveSession {
  private generation = 0;
  private listeners = new Set<() => void>();
  private state: VideoArchiveState = {
    status: "idle", source: null, loaded: null, error: null,
  };

  getSnapshot = (): VideoArchiveState => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private update(state: VideoArchiveState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  /** Returns null for a failed, closed or superseded read; inspect state.error. */
  open = async (source: VideoArchiveSource, archiveKey?: CryptoKey): Promise<OpenedVideoArchive | null> => {
    const key = ++this.generation;
    this.update({ ...this.state, status: "loading", source, error: null });
    let playback: PlayableVideoArchive;
    try {
      const archive = await readVideoArchive(source, archiveKey);
      if (key !== this.generation) return null;
      playback = createArchivePlayback(archive);
    } catch (cause) {
      if (key === this.generation)
        this.update({
          ...this.state,
          status: "error",
          error: cause instanceof Error ? cause : new Error(String(cause)),
        });
      return null;
    }
    const previous = this.state.loaded;
    const loaded = { source, playback, key };
    this.update({ status: "ready", source, loaded, error: null });
    previous?.playback.dispose();
    return loaded;
  };

  /** Cancel pending reads and release the current package. Safe to call twice. */
  close = (): void => {
    this.generation++;
    const previous = this.state.loaded;
    this.update({ status: "idle", source: null, loaded: null, error: null });
    previous?.playback.dispose();
  };
}
