import React, { useState } from "react";
import type {
  LocalWorkspaceInfo,
  S3Profile,
} from "@prompthon/promeo-studio-core";
import { jsonRequest } from "./transport.js";
import { useI18n } from "./i18n.js";
import { clearPreviewCache } from "./asset-preview.js";
export function LocalSettings({
  base,
  info,
  onRefresh,
}: {
  base: string;
  info: LocalWorkspaceInfo;
  onRefresh: () => Promise<void>;
}) {
  const { t } = useI18n(),
    [profile, setProfile] = useState({
      name: "",
      region: "",
      bucket: "",
      prefix: "video-studio",
      profile: "",
    }),
    [connection, setConnection] = useState({
      origin: "http://localhost:3303",
      issuer: "",
      clientId: "",
      redirect: "http://127.0.0.1:43180/callback",
    }),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loginUrl, setLoginUrl] = useState("");
  const run = async (fn: () => Promise<unknown>, success = "") => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn();
      setMessage(success);
      await onRefresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const request = (route: string, input: unknown) =>
    jsonRequest<any>(`${base}/api/video-local/${route}`, input);
  return (
    <div className="vs-local-settings">
      <h2>{t("S3 profiles")}</h2>
      <p>
        {t(
          "Set up your own AWS account and a private S3 bucket. Credentials stay in your local AWS profile, outside the browser.",
        )}
      </p>
      <a
        href="https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/getting-started-nodejs.html"
        target="_blank"
        rel="noreferrer"
      >
        {t("AWS setup guide")} ↗
      </a>
      <div className="vs-config-grid">
        {(
          [
            ["name", "Profile name"],
            ["region", "Region"],
            ["bucket", "Bucket"],
            ["prefix", "Dedicated prefix"],
            ["profile", "AWS profile (optional)"],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            {t(label)}
            <input
              aria-label={t(label)}
              value={profile[key]}
              onChange={(e) =>
                setProfile({ ...profile, [key]: e.target.value })
              }
            />
          </label>
        ))}
      </div>
      <button
        disabled={
          busy ||
          !profile.name ||
          !profile.region ||
          !profile.bucket ||
          !profile.prefix
        }
        onClick={() => void run(() => request("profiles", profile))}
      >
        {t("Save S3 profile")}
      </button>
      {info.profiles.map((p) => (
        <div className="vs-local-file" key={p.id}>
          <b>{p.name}</b>
          <small>
            {p.region} · s3://{p.bucket}/{p.prefix}
          </small>
          <button
            disabled={busy}
            onClick={() =>
              void run(
                () => request(`profiles/${p.id}/test`, {}),
                "Connection successful",
              )
            }
          >
            {t("Test connection")}
          </button>
        </div>
      ))}
      <h2>{t("Prompthon connection")}</h2>
      <p>{t("Projects use your personal Team in My Space.")}</p>
      <div className="vs-config-grid">
        {(
          [
            ["origin", "Community origin"],
            ["issuer", "OAuth issuer"],
            ["clientId", "Registered client ID"],
            ["redirect", "Registered callback"],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            {t(label)}
            <input
              aria-label={t(label)}
              value={connection[key]}
              onChange={(e) =>
                setConnection({ ...connection, [key]: e.target.value })
              }
            />
          </label>
        ))}
      </div>
      <button
        disabled={busy || !connection.issuer || !connection.clientId}
        onClick={() =>
          void run(async () => {
            const result = await request("connections/login", connection);
            setLoginUrl(result.authorizationUrl);
            window.open(
              result.authorizationUrl,
              "_blank",
              "noopener,noreferrer",
            );
          }, "Complete sign-in in the opened page, then refresh.")
        }
      >
        {t("Connect Prompthon")}
      </button>
      {loginUrl && (
        <a href={loginUrl} target="_blank" rel="noreferrer">
          {t("Open sign-in page")} ↗
        </a>
      )}
      {info.connections.map((c) => (
        <div className="vs-local-file" key={c.id}>
          <b>{c.origin}</b>
          <small>
            {t(c.connected ? "Connected" : "Sign in required")} {c.actorId}
          </small>
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const result = await request("connections/login", {
                  id: c.id,
                  origin: c.origin,
                  issuer: c.issuer,
                  clientId: c.clientId,
                  redirect: c.redirect,
                });
                setLoginUrl(result.authorizationUrl);
                window.open(
                  result.authorizationUrl,
                  "_blank",
                  "noopener,noreferrer",
                );
              }, "Complete sign-in in the opened page, then refresh.")
            }
          >
            {t("Reconnect")}
          </button>
          <button
            disabled={busy}
            onClick={() =>
              void run(() => request(`connections/${c.id}/logout`, {}))
            }
          >
            {t("Sign out")}
          </button>
        </div>
      ))}
      <h2>{t("Prepare local renderer")}</h2>
      <p>
        {t("Install the pinned render browser before the first MP4 export.")}
      </p>
      <button
        disabled={busy}
        onClick={() =>
          void run(
            () =>
              jsonRequest(
                `${base}/api/video-local/setup`,
                {},
                AbortSignal.timeout(600000),
              ),
            "Renderer ready",
          )
        }
      >
        {t("Prepare local renderer")}
      </button>
      <p className="vs-muted">
        {t("Workspace")}: {info.directory}
      </p>
      <button
        disabled={busy}
        onClick={() =>
          void run(async () => {
            await request("cache/clear", {});
            clearPreviewCache();
          }, "Preview cache cleared")
        }
      >
        {t("Clear preview cache")}
      </button>
      {busy && <p role="status">{t("Loading…")}</p>}
      {message && <p role="status">{t(message)}</p>}
      {error && (
        <p className="vs-error" role="alert">
          {t(error)}
        </p>
      )}
    </div>
  );
}
