import type { AssetRef } from "@prompthon/promeo-contracts";

/** Bound authorization fan-out and discard work after a newer load or revocation. */
export async function resolveAssetUrls(
  assets: AssetRef[],
  resolve: (asset: AssetRef) => Promise<string>,
  isCurrent: () => boolean,
): Promise<Record<string, string> | null> {
  const urls: Record<string, string> = {};
  let cursor = 0,
    failed = false;
  await Promise.all(
    Array.from({ length: Math.min(4, assets.length) }, async () => {
      while (!failed && isCurrent() && cursor < assets.length) {
        const asset = assets[cursor++]!;
        try {
          const url = await resolve(asset);
          if (isCurrent()) urls[`${asset.id}@${asset.version}`] = url;
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    }),
  );
  return isCurrent() ? urls : null;
}
