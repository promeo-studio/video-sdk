import type { SceneHost } from "./scene-progress.js";

interface SessionState {
  actor: string | null | undefined;
  unavailable: boolean;
  epoch: number;
}

// One in-memory identity per open player. Never store credentials in a project
// or share an actor between players that happen to use the same host.
export function createSceneSession(host: SceneHost) {
  let state: SessionState = { actor: undefined, unavailable: false, epoch: 0 };
  let owner: string | null = null;
  let pending: Promise<string | null> | undefined;
  const listeners = new Set<() => void>();

  const check = () => {
    if (pending) return pending;
    const request = Promise.resolve().then(() => host.currentActor()).then(
      (id) => commit(typeof id === "string" && id.trim() ? id : null, false),
      () => commit(null, true),
    );
    function commit(actor: string | null, unavailable: boolean): string | null {
      if (pending !== request) return null;
      pending = undefined;
      // A network failure hides the Sheet but doesn't destroy answers. Only a
      // confirmed logout or change of identity resets the progress tree.
      const reset = !unavailable && owner !== null && owner !== actor;
      if (!unavailable) owner = actor;
      if (state.actor !== actor || state.unavailable !== unavailable) {
        state = { actor, unavailable, epoch: state.epoch + Number(reset) };
        for (const notify of listeners) notify();
      }
      return actor;
    }
    pending = request;
    return request;
  };

  return {
    snapshot: () => state,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    check,
    // A host account change supersedes any check already in flight.
    invalidate() {
      pending = undefined;
    },
  };
}
