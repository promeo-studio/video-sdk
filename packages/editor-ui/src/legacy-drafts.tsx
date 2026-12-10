import React, { useEffect, useState } from "react";
import {
  referencedAssets,
  type VideoDocument,
} from "@prompthon/promeo-contracts";
import type { StudioHost, StorageBinding } from "@prompthon/promeo-studio-core";
import { stored, persist } from "./storage.js";
import { saveProjectCopy } from "./local-copy.js";
import { useI18n } from "./i18n.js";

/** Only the earlier explicit local-draft index is eligible. Team caches are never imported. */
export function LegacyDrafts({
  host,
  binding,
  run,
  onImported,
}: {
  host: StudioHost | null;
  binding: StorageBinding;
  run: (fn: () => Promise<void>) => Promise<void>;
  onImported: (document: VideoDocument) => Promise<void>;
}) {
  const { t } = useI18n();
  const [drafts, setDrafts] = useState<Array<{ id: string; name: string }>>([]);
  useEffect(() => {
    void stored<Array<{ id: string; name: string }>>(
      "local-project-index",
    ).then((items) => setDrafts(items ?? []));
  }, []);
  if (!drafts.length) return null;
  return (
    <section className="vs-panel">
      <h2>{t("Earlier browser drafts")}</h2>
      <p className="vs-muted">
        {t(
          "Import a copy into this workspace. The original browser draft is preserved.",
        )}
      </p>
      {drafts.map((draft) => (
        <button
          key={draft.id}
          disabled={!host}
          onClick={() =>
            void run(async () => {
              if (!host) return;
              const cached = await stored<{ document: VideoDocument }>(
                `local:${draft.id}`,
              );
              if (!cached) throw new Error("Browser draft not found.");
              for (const asset of referencedAssets(cached.document.graph)) {
                const blob = await stored<Blob>(
                  `asset:${asset.id}@${asset.version}`,
                );
                if (!blob) throw new Error(`Asset missing: ${asset.name}`);
                await persist(
                  `staged:${host.scope}:asset:${asset.id}@${asset.version}`,
                  blob,
                );
              }
              await onImported(
                (
                  await saveProjectCopy(
                    cached.document,
                    draft.name,
                    binding,
                    host,
                  )
                ).document,
              );
            })
          }
        >
          {t("Import a copy")} · {draft.name}
        </button>
      ))}
    </section>
  );
}
