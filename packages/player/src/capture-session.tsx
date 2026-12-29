import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  captureDefinitions,
  captureField,
  gradeCapture,
  projectData,
  resolvePolicy,
  type CaptureDefinition,
  type CaptureState,
  type VideoDocument,
  type Json,
  type SheetBlock,
} from "@prompthon/promeo-contracts";
import { capturePackageHash } from "@prompthon/promeo-encoder";
import {
  captureBatches,
  captureStore,
  restoredValue,
  type SavedCapture,
} from "./capture-store.js";
import {
  answered,
  type SceneHost,
  type SceneProgress,
} from "./scene-progress.js";

export function useCaptureSession(
  document: VideoDocument,
  host: SceneHost,
  actor: string | null | undefined,
) {
  const release = document.captureRelease?.id;
  const project = document.projectId;
  const teamAccess = document.captureRelease?.teamAccess;
  const modes = useMemo(
    () =>
      new Set<string>(
        document.captureRelease?.modes ??
          captureDefinitions(document.graph).map((d) => d.capture),
      ),
    [document],
  );
  const canCollect = modes.has("Anonymous") || modes.has("Identified");
  const hash = capturePackageHash(document);
  const store = useMemo(
    () =>
      release && canCollect ? captureStore(project, release, hash) : undefined,
    [project, release, hash, canCollect],
  );
  // Layout effects may run for a new account before the old effect has cleaned up.
  // Discard its view synchronously, even when both actors have the same release open.
  const active = useMemo(() => ({ current: true }), [store, actor, host]);
  const [bound, setBound] = useState(active);
  const [localRecords, setRecords] = useState<SavedCapture[]>([]);
  const [serverAnswers, setKnown] = useState<CaptureState["answers"]>([]);
  const records = useMemo(
    () => (bound === active ? localRecords : []),
    [active, bound, localRecords],
  );
  const known = useMemo(
    () => (bound === active ? serverAnswers : []),
    [active, bound, serverAnswers],
  );
  const [warning, setWarning] = useState("");
  const [loading, setLoading] = useState(!!store);
  const [sending, setSending] = useState(false);
  const [localOnly, setLocalOnly] = useState(false);
  const pending = records.filter(
    (r) =>
      !r.receipt &&
      (!r.request.expectedActor || r.request.expectedActor === actor),
  );

  useEffect(() => {
    active.current = true;
    setBound(active);
    setSending(false);
    setLocalOnly(false);
    let stale = false;
    setKnown([]);
    setWarning("");
    setRecords([]);
    if (!store || !release) {
      setLoading(false);
      return;
    }
    setLoading(true);
    store
      .read()
      .then(async ({ identity, records }) => {
        if (stale) return;
        setRecords(records);
        setLoading(false);
        if (!host.capture) return;
        const calls = [];
        if (modes.has("Anonymous"))
          calls.push(
            host.capture(project, release, {
              state: true,
              mode: "Anonymous",
              anonymousId: identity.anonymousId,
              packageHash: hash,
              teamAccess,
            }),
          );
        if (actor && modes.has("Identified"))
          calls.push(
            host.capture(project, release, {
              state: true,
              mode: "Identified",
              expectedActor: actor,
              packageHash: hash,
              teamAccess,
            }),
          );
        const results = await Promise.allSettled(calls);
        if (!stale) {
          setKnown(
            results.flatMap((r) =>
              r.status === "fulfilled" && "answers" in r.value
                ? r.value.answers
                : [],
            ),
          );
          const reasons = results.flatMap((r) =>
            r.status === "rejected" ? [String(r.reason)] : [],
          );
          if (reasons.some((message) => message.includes("capture_409")))
            setWarning("mismatch");
          else if (reasons.some((message) => message.includes("capture_410")))
            setWarning("closed");
        }
      })
      .catch(() => {
        if (!stale) {
          setLoading(false);
          setWarning("storage");
        }
      });
    return () => {
      stale = true;
      active.current = false;
    };
  }, [store, actor, host, release, hash, project, teamAccess, modes]);

  const inflight = useRef(new Set<string>());
  const verified = useMemo(() => new Set<string>(), [store, actor, host]);
  const deliver = useCallback(
    async (rows: SavedCapture[], claim = false) => {
      if (!store || !release || !host.capture || !rows.length) return;
      setSending(true);
      setWarning("");
      try {
        for (const saved of rows) {
          let row = saved;
          const { request } = row;
          if (row.receipt || inflight.current.has(request.requestId)) continue;
          const identified = request.mode === "Identified";
          if (
            identified &&
            (!actor ||
              (request.expectedActor
                ? request.expectedActor !== actor
                : !claim))
          )
            continue;
          inflight.current.add(request.requestId);
          try {
            // A portable file must prove that its bytes match the registered release before sending any answers.
            if (hash && !verified.has(request.mode)) {
              const result = await host.capture(project, release, {
                mode: request.mode,
                state: true,
                ...(identified
                  ? { expectedActor: actor! }
                  : { anonymousId: request.anonymousId }),
                packageHash: hash,
                teamAccess,
              });
              if (!("answers" in result)) throw new Error("capture_409");
              verified.add(request.mode);
            }
            if (identified && !request.expectedActor && actor) {
              row = { ...row, request: { ...request, expectedActor: actor } };
              await store.update(row);
              if (!active.current) continue;
              setRecords((old) =>
                old.map((r) =>
                  r.request.requestId === request.requestId ? row : r,
                ),
              );
            }
            const receipt = await host.capture(project, release, row.request);
            if (
              !("itemsById" in receipt) ||
              receipt.requestId !== request.requestId ||
              !Object.keys(request.answersById).every(
                (key) => receipt.itemsById[key],
              )
            )
              throw new Error("Missing receipt");
            const updated = { ...row, receipt };
            await store.update(updated);
            if (active.current)
              setRecords((old) =>
                old.map((r) =>
                  r.request.requestId === request.requestId ? updated : r,
                ),
              );
          } catch (error) {
            const message = String(error);
            if (active.current)
              setWarning(
                message.includes("capture_409")
                  ? "mismatch"
                  : message.includes("capture_410")
                    ? "closed"
                    : /capture_(403|404|410|422)/.test(message)
                      ? "denied"
                      : "offline",
              );
          } finally {
            inflight.current.delete(request.requestId);
          }
        }
      } finally {
        if (active.current) setSending(false);
      }
    },
    [actor, host, project, release, store, hash, verified, teamAccess],
  );

  async function commit(items: CaptureDefinition[], state: SceneProgress) {
    if (!store || localOnly || !items.length) return;
    const batches = captureBatches(
      items,
      state.answers,
      state.revealed,
      actor,
      hash,
    );
    if (!batches.length) return;
    if (teamAccess) for (const batch of batches) batch.teamAccess = true;
    let rows: SavedCapture[];
    try {
      rows = await store.append(batches);
    } catch (error) {
      setWarning("storage");
      throw error;
    }
    if (!active.current) return;
    setRecords((old) => [...old, ...rows]);
    if (warning !== "mismatch" && warning !== "closed") void deliver(rows);
  }

  const restore = useCallback(
    (items: CaptureDefinition[], state: SceneProgress) => {
      for (const item of items) {
        if (item.capture === "Local" || state.resubmit.has(item.blockId))
          continue;
        const value = restoredValue(item, records, known, actor);
        if (value === undefined) continue;
        if (!state.answers.has(item.blockId) || item.resubmission === "Once") {
          state.answers.set(item.blockId, value);
          state.committed.set(item.blockId, value);
          const review = state.reviews.get(item.blockId);
          if (review) review.value = value;
        }
      }
    },
    [records, known, actor],
  );
  const markExposed = (items: CaptureDefinition[]) => {
    if (!localOnly && items.length)
      void store?.markExposed(items, actor).catch(() => setWarning("storage"));
  };
  const reviewValue = (item: CaptureDefinition, value?: Json) =>
    item.capture !== "Local" && item.resubmission === "Once"
      ? (restoredValue(item, records, known, actor) ?? value)
      : value;
  return {
    commit,
    restore,
    markExposed,
    reviewValue,
    loading,
    release,
    canCollect,
    identified: modes.has("Identified"),
    host,
    actor,
    sending,
    pending,
    warning,
    records,
    localOnly,
    skip: () => setLocalOnly(true),
    retry: () => deliver(pending, true),
  };
}
export type CaptureSession = ReturnType<typeof useCaptureSession>;

export function CaptureNotice({
  session: s,
  zh,
}: {
  session: CaptureSession;
  zh: boolean;
}) {
  const needsSignIn =
    s.pending.some((row) => row.request.mode === "Identified") && !s.actor;
  const locked =
    !s.actor &&
    s.records.some((row) => !row.receipt && row.request.expectedActor);
  if (!s.canCollect) return null;
  if (!s.release)
    return (
      <small role="status" className="pr-capture-note">
        {zh ? "预览 · 回答仅保留在本次练习中" : "Preview · Practice only"}
      </small>
    );
  const t = (cn: string, en: string) => (zh ? cn : en);
  if (s.localOnly)
    return <small role="status">{t("仅本次练习", "Practice only")}</small>;
  if (s.warning === "storage")
    return (
      <div className="pr-capture-note" role="alert">
        {t(
          "无法保存待交回答。请释放空间后重试。",
          "Local storage unavailable. Free up space and retry.",
        )}
        <button onClick={s.skip}>{t("仅本次练习", "Practice only")}</button>
      </div>
    );
  if (s.warning === "closed")
    return (
      <div className="pr-capture-note" role="status">
        {t(
          "此版本已停止收集。回答仅保存在本机。",
          "Collection closed. Responses stay on this device.",
        )}
        {s.pending.length > 0 && (
          <button onClick={() => void s.retry()}>
            {t("重新检查", "Check again")}
          </button>
        )}
      </div>
    );
  if (s.warning === "mismatch")
    return (
      <div role="alert">
        {t(
          "此副本与发布记录不匹配，请核对原文件。",
          "Check the original release. This copy does not match.",
        )}
      </div>
    );
  if (locked && !s.pending.length)
    return (
      <div className="pr-capture-note" role="status">
        {t(
          "本机有待补交的实名回答。",
          "Signed-in responses are pending on this device.",
        )}
        <button onClick={() => void s.host.login()}>
          {t("使用原账号登录", "Sign in with original account")}
        </button>
      </div>
    );
  if (!s.pending.length)
    return s.records.some(
      (r) =>
        r.receipt &&
        (!r.request.expectedActor || r.request.expectedActor === s.actor),
    ) ? (
      <small role="status" className="pr-capture-note">
        {t("回答已归档", "Responses saved")}
      </small>
    ) : null;
  return (
    <div className="pr-capture-note" role="status">
      <span>
        {s.warning === "denied"
          ? t(
              "暂无法归档，请检查收集状态和权限。",
              "Check permissions and collection status.",
            )
          : s.sending
            ? t("正在提交…", "Submitting…")
            : t("已保存在本机，待提交", "Saved on this device · Pending")}
      </span>
      {needsSignIn && (
        <button onClick={() => void s.host.login()}>
          {t("登录后提交", "Sign in to submit")}
        </button>
      )}
      {s.host.capture &&
        (!needsSignIn ||
          s.pending.some((row) => row.request.mode === "Anonymous")) && (
          <button disabled={s.sending} onClick={() => void s.retry()}>
            {s.pending.some(
              (r) =>
                r.request.mode === "Identified" && !r.request.expectedActor,
            ) && s.actor
              ? t("确认使用当前账号补交", "Submit with current account")
              : t("重试", "Retry")}
          </button>
        )}
    </div>
  );
}

export function finishReviews(
  blocks: SheetBlock[],
  document: VideoDocument,
  state: SceneProgress,
  items: CaptureDefinition[] = [],
) {
  const { locale, captureDefaults } = projectData(document.graph);
  let pause = false;
  for (const block of blocks) {
    const field = captureField(block);
    if (!field || !captureDefaults) continue;
    const key = block.blockId;
    const { reveal } = resolvePolicy(captureDefaults, field);
    const value = state.answers.get(key);
    if (answered(value)) state.committed.set(key, value!);
    const repeated = state.resubmit.delete(key);
    if (reveal === "Never" || (!field.answerKey && !field.referenceAnswer))
      continue;
    state.reviews.set(key, {
      block,
      value,
      locale,
      definition: items.find((i) => i.blockId === key),
    });
    if (reveal === "OnPageComplete" && (repeated || !state.revealed.has(key))) {
      state.revealed.add(key);
      pause = true;
    }
  }
  return pause;
}

export function optionText(value: Json | undefined, locale: string): string {
  if (value && typeof value === "object" && !Array.isArray(value))
    return String(
      value[locale] ??
        value[locale.split("-")[0]] ??
        value.default ??
        value.en ??
        "",
    );
  return String(value ?? "");
}

export function AnswerReview({
  block,
  value,
  locale,
}: {
  block: SheetBlock;
  value?: Json;
  locale: string;
}) {
  const field = captureField(block)!;
  const zh = /^zh/i.test(locale);
  const show = (raw: Json) =>
    (Array.isArray(raw) ? raw : [raw])
      .map((k) =>
        optionText(
          typeof k === "string" && Object.hasOwn(field.optionsById, k)
            ? field.optionsById[k]
            : k,
          locale,
        ),
      )
      .join(zh ? "、" : ", ");
  const ids = field.answerKey?.correctOptionIds ?? [];
  const score = gradeCapture(ids, value);
  return (
    <div className="pr-feedback">
      <strong>
        {optionText(
          block.preset.label ?? block.preset.question ?? block.preset.title,
          locale,
        )}
      </strong>
      <div>
        {zh ? "你的回答 · " : "Your answer · "}
        {answered(value) ? show(value!) : zh ? "未回答" : "Unanswered"}
      </div>
      <div>
        {zh ? "参考答案 · " : "Answer key · "}
        {field.referenceAnswer || show(ids)}
        {score !== null && (
          <b>
            {score
              ? zh
                ? " ✓ 正确"
                : " ✓ Correct"
              : zh
                ? " ✗ 有误"
                : " ✗ Incorrect"}
          </b>
        )}
      </div>
    </div>
  );
}
