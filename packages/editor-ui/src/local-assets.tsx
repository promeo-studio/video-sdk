import React, { useEffect, useState } from "react";
import type { StudioHost, AssetItem } from "@prompthon/promeo-studio-core";
import type { AssetRef } from "@prompthon/promeo-contracts";
import { useI18n } from "./i18n.js";
export function LocalAssets({
  host,
  projectId,
  onAsset,
  onReplace,
}: {
  host: StudioHost;
  projectId: string;
  onAsset: (asset: AssetRef) => void;
  onReplace?: (old: AssetRef, asset: AssetRef) => void;
}) {
  const { t } = useI18n(),
    [file, setFile] = useState(""),
    [policy, setPolicy] = useState<"reference" | "copy">("reference"),
    [items, setItems] = useState<AssetItem[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const refresh = () =>
    host.assets.list(projectId).then((r) => setItems(r.items));
  useEffect(() => {
    void refresh().catch((e) => setError(e.message));
  }, [host, projectId]);
  return (
    <div className="vs-local-paths">
      <p>
        {t(
          "Original files are checked by content hash. A changed file must be imported as a new version.",
        )}
      </p>
      <label>
        {t("File path")}
        <input
          aria-label={t("File path")}
          value={file}
          onChange={(e) => setFile(e.target.value)}
          placeholder={
            navigator.platform.includes("Win")
              ? "C:\\Users\\…\\photo.png"
              : "/Users/…/photo.png"
          }
        />
      </label>
      <select
        aria-label={t("Save location")}
        value={policy}
        onChange={(e) => setPolicy(e.target.value as typeof policy)}
      >
        <option value="reference">{t("Reference original (default)")}</option>
        <option value="copy">{t("Copy into workspace")}</option>
      </select>
      <button
        disabled={busy || !file.trim()}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const asset = await host.assets.importPath!(projectId, {
              path: file,
              policy,
            });
            onAsset(asset);
            await refresh();
            setFile("");
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {t("Import file")}
      </button>
      {error && (
        <p className="vs-error" role="alert">
          {t(error)}
        </p>
      )}
      <h3>{t("Referenced files")}</h3>
      {items
        .filter((i) => i.origin)
        .map((i) => (
          <div
            className="vs-local-file"
            key={`${i.asset.id}@${i.asset.version}`}
          >
            <b>{i.asset.name}</b>
            <small>{i.origin}</small>
            {i.policy === "reference" && onReplace && (
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const asset = await host.assets.importPath!(projectId, {
                      path: file.trim() || i.origin!,
                      policy: "reference",
                      category: i.category,
                    });
                    onReplace(i.asset, asset);
                    await refresh();
                    setError("");
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t("Use new file version")}
              </button>
            )}
            {i.policy === "reference" && (
              <button
                disabled={!file.trim() || busy}
                onClick={async () => {
                  try {
                    setBusy(true);
                    await host.assets.relink!(projectId, i.asset, file);
                    await refresh();
                    setError("");
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t("Relink matching original")}
              </button>
            )}
          </div>
        ))}
    </div>
  );
}
