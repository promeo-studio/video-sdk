# @prompthon/promeo-renderer

Readonly React 19 renderer for Prompthon Video schema 1 and Remotion 4.0.532. No Community authentication/database coupling.

```tsx
import {VideoPlayer} from '@prompthon/promeo-renderer/player';
<VideoPlayer document={json} registry={installedRenderers}
  resolveAsset={asset => versionPinnedUrls[`${asset.id}@${asset.version}`]}/>
```

The resolver is synchronous: preload/refresh authorized URLs before mounting the Player. Browser preview and Node export use `VideoComposition` from the root entry. Thumbnail is exported from `/player`. Custom components use `SegmentRendererProps`; registry keys are `id@version`. `missingRenderers()` reports incompatible versions explicitly. The consumer must install matching extensions; JSON never installs or evaluates source.

`/node` is the separate Node-only snapshot/render entry. Do not import it from a browser bundle. The browser entry imports no Node filesystem, encoding, Community or identity code. Applications own media authorization, renewal and publication subscriptions. Apache-2.0 covers our source; Remotion's separate license still applies.
# Portable ZIP playback

`@prompthon/promeo-renderer/archive` reads existing protocol v1 Studio packages.
It validates the project and SHA-256 media references without a backend. It has
no Node, database or credential dependencies.

```tsx
import {readVideoArchive, createArchivePlayback} from '@prompthon/promeo-renderer/archive';
import {VideoPlayer} from '@prompthon/promeo-renderer/player';
const opened = createArchivePlayback(await readVideoArchive(file));
// Mount with your installed renderer registry when the project uses extensions.
<VideoPlayer document={opened.document} resolveAsset={opened.resolveAsset} registry={registry} />;
// After unmounting or replacing the package:
opened.dispose();
```

The archive format is `document.json` and `assets/{id}/{version}`. Uploaded source
is data; it is never evaluated by the archive reader. Package/API version 0.2.0
preserves document protocol 1 and the standard renderer reference 0.1.0.
