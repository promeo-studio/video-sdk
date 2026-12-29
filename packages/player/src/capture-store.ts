import {
  captureAddress,
  id,
  validResponse,
  type CaptureDefinition,
  type CaptureRequest,
  type CaptureReceipt,
  type CaptureState,
  type Json,
} from "@prompthon/promeo-contracts";

export interface SavedCapture {
  scope: string;
  request: CaptureRequest;
  receipt?: CaptureReceipt;
}
interface Identity {
  anonymousId: string;
  sequenceId: string;
  next: number;
  exposures?: Record<string, true>;
}

export interface CaptureStore {
  read(): Promise<{ identity: Identity; records: SavedCapture[] }>;
  append(requests: CaptureRequest[]): Promise<SavedCapture[]>;
  update(record: SavedCapture): Promise<void>;
  markExposed(
    items: CaptureDefinition[],
    actor: string | null | undefined,
  ): Promise<void>;
}

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("promeo-responses", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("devices");
      db.createObjectStore("requests", {
        keyPath: "request.requestId",
      }).createIndex("scope", "scope");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

/** The ordinal and the pending batches commit together, including across browser tabs. */
export function captureStore(
  projectId: string,
  releaseId: string,
  packageHash?: string,
): CaptureStore {
  const scope = JSON.stringify([projectId, releaseId, packageHash]);
  const exposureKey = (
    mode: CaptureRequest["mode"],
    actor: string | null | undefined,
    path: string[],
    questionId: string,
  ) =>
    JSON.stringify([
      scope,
      mode,
      mode === "Anonymous" ? null : (actor ?? null),
      path,
      questionId,
    ]);
  async function transaction<T>(
    work: (
      identity: Identity,
      requests: IDBObjectStore,
      finish: (value: T) => void,
    ) => void,
  ) {
    const db = await database();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(["devices", "requests"], "readwrite");
        const devices = tx.objectStore("devices");
        const get = devices.get(projectId);
        let result: T;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () =>
          reject(tx.error ?? new Error("Capture storage unavailable"));
        get.onsuccess = () => {
          const identity: Identity = get.result ?? {
            anonymousId: id(),
            sequenceId: id(),
            next: 1,
          };
          work(identity, tx.objectStore("requests"), (value) => {
            result = value;
          });
          devices.put(identity, projectId);
        };
      });
    } finally {
      db.close();
    }
  }
  return {
    read: () =>
      transaction((identity, store, done) => {
        const read = store.index("scope").getAll(scope);
        read.onsuccess = () => done({ identity, records: read.result });
      }),
    append: (requests) =>
      transaction((identity, store, done) => {
        const records = requests.map((request) => {
          const ordinal = identity.next++;
          const anonymous = request.mode === "Anonymous";
          if (anonymous) request.anonymousId = identity.anonymousId;
          for (const [questionId, answer] of Object.entries(
            request.answersById,
          )) {
            answer.afterReveal ||=
              !!identity.exposures?.[
                exposureKey(
                  request.mode,
                  request.expectedActor,
                  request.instancePath,
                  questionId,
                )
              ];
            answer.ordinal = ordinal;
            answer.sequenceId = anonymous
              ? identity.anonymousId
              : identity.sequenceId;
          }
          const row = { scope, request };
          store.add(row);
          return row;
        });
        done(records);
      }),
    markExposed: (items, actor) =>
      transaction((identity, _, done) => {
        const exposures = (identity.exposures ??= {});
        for (const item of items)
          if (item.capture !== "Local") {
            exposures[
              exposureKey(
                item.capture,
                actor,
                item.instancePath,
                item.questionId,
              )
            ] = true;
          }
        done(undefined);
      }),
    update: (record) =>
      transaction((_, store, done) => {
        const get = store.get(record.request.requestId);
        get.onsuccess = () => {
          const previous: SavedCapture = get.result;
          if (
            !previous ||
            previous.scope !== scope ||
            (previous.request.expectedActor &&
              previous.request.expectedActor !== record.request.expectedActor)
          ) {
            store.transaction.abort();
            return;
          }
          if (!previous.receipt) store.put(record);
          done(undefined);
        };
      }),
  };
}

export function captureBatches(
  items: CaptureDefinition[],
  values: Map<string, Json>,
  revealed: Set<string>,
  actor?: string | null,
  packageHash?: string,
) {
  const groups = new Map<string, CaptureRequest>();
  for (const item of items) {
    const value = values.get(item.blockId);
    if (
      item.capture === "Local" ||
      value === undefined ||
      value === "" ||
      (Array.isArray(value) && !value.length)
    )
      continue;
    if (!validResponse(item, value)) throw new Error("Invalid response");
    let request = groups.get(item.capture);
    if (!request) {
      request = {
        mode: item.capture,
        attemptId: id(),
        requestId: id(),
        instancePath: item.instancePath,
        sceneId: item.sceneId,
        answersById: {},
        packageHash,
      };
      if (item.capture === "Identified" && actor) request.expectedActor = actor;
      groups.set(item.capture, request);
    }
    request.answersById[item.questionId] = {
      value: structuredClone(value),
      afterReveal: revealed.has(item.blockId),
      ordinal: 0,
      sequenceId: "",
    };
  }
  return [...groups.values()];
}

export function latestLocal(
  records: SavedCapture[],
  actor: string | null | undefined,
) {
  const latest = new Map<
    string,
    {
      ordinal: number;
      value: Json;
      pending: boolean;
      mode: CaptureRequest["mode"];
    }
  >();
  for (const { request, receipt } of records) {
    if (request.expectedActor && request.expectedActor !== actor) continue;
    if (actor && request.mode === "Identified" && !request.expectedActor)
      continue;
    for (const [questionId, answer] of Object.entries(request.answersById)) {
      const key = captureAddress(request.instancePath, questionId);
      if ((latest.get(key)?.ordinal ?? -1) >= answer.ordinal) continue;
      latest.set(key, {
        ordinal: answer.ordinal,
        mode: request.mode,
        pending: !receipt,
        value: receipt?.itemsById[questionId]?.value ?? answer.value,
      });
    }
  }
  return latest;
}

export function restoredValue(
  item: CaptureDefinition,
  records: SavedCapture[],
  remote: CaptureState["answers"],
  actor: string | null | undefined,
) {
  const address = captureAddress(item.instancePath, item.questionId);
  const local = latestLocal(records, actor).get(address);
  if (
    local?.mode === item.capture &&
    (local.pending || item.resubmission === "Once")
  )
    return local.value;
  return (
    remote.find(
      (row) => captureAddress(row.instancePath, row.questionId) === address,
    )?.value ?? (local?.mode === item.capture ? local.value : undefined)
  );
}
