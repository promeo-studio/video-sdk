"use client";
import React, { useEffect, useMemo, useReducer, useState, useSyncExternalStore } from "react";
import type { SceneHost } from "./scene-progress.js";
import { PlayerIcon } from "./player-icons.js";
import { createSceneSession } from "./scene-session.js";

export function useSceneLogin(host: SceneHost, projectId: string) {
  const session = useMemo(() => createSceneSession(host), [host, projectId]);
  const state = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
  const [enabled, enable] = useReducer(() => true, false);
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => { void session.check(); };
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    const unsubscribe = host.subscribe?.(() => {
      session.invalidate();
      refresh();
    });
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      session.invalidate();
      unsubscribe?.();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [session, enabled, host]);
  return { ...state, check: session.check, enable };
}

export function SceneLogin({
  host,
  session,
  zh,
}: {
  host: SceneHost;
  session: ReturnType<typeof useSceneLogin>;
  zh: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!pending) return;
    // Some embedded browsers do not restore focus when the sign-in tab closes.
    const poll = window.setInterval(() => {
      void session.check();
    }, 2500);
    const timeout = window.setTimeout(() => setPending(false), 120000);
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(timeout);
    };
  }, [pending, session.check]);
  const login = async () => {
    try {
      setFailed(false);
      await host.login();
      setPending(true);
      await session.check();
    } catch {
      setFailed(true);
      setPending(false);
    }
  };
  const message = session.unavailable
    ? zh
      ? "暂时无法连接账号服务，请稍后重试。"
      : "The account service is unavailable. Try again shortly."
    : failed
      ? zh
        ? "无法打开登录窗口，请重试。"
        : "Could not open the sign-in window. Please try again."
      : pending
        ? zh
          ? "请在登录窗口完成验证，本节将自动解锁。"
          : "Complete sign-in in the other window to unlock this scene."
        : host.accountName
          ? zh
            ? `请使用 ${host.accountName} 账号登录后答题。`
            : `Sign in with your ${host.accountName} account to answer questions.`
          : zh
            ? "本节需要填写内容，请先登录。"
            : "Sign in to respond to this lesson.";
  return (
    <section className="pr-sheet pr-auth" aria-live="polite">
      <div className="pr-login">
        <PlayerIcon name="lock" size={28} />
        <h2>{session.unavailable ? (zh ? "账号服务暂不可用" : "Account unavailable")
          : (zh ? "登录后继续" : "Sign in to continue")}</h2>
        <p>{message}</p>
        <div>
          {!session.unavailable && (
            <button className="pr-primary" type="button" onClick={login}>
              {zh ? "登录" : "Sign in"}
            </button>
          )}
          {(pending || session.unavailable) && (
            <button type="button" onClick={() => void session.check()}>
              {zh ? "重新验证" : "Check again"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
