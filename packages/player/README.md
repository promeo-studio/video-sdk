# @prompthon/promeo-player

Embeddable Prometheus Video Player for React 19. Play a complete `.prompthon.zip`
or a protocol v1 JSON document inside another application. Uses the same
Composition as Studio and MP4 export, with Remotion pinned to 4.0.532.

## Embed a ZIP

```tsx
import {useRef, useState} from 'react';
import {VideoArchivePlayer, type PlayerRef} from '@prompthon/promeo-player';

function Preview() {
  const [file, setFile] = useState<File | null>(null);
  const player = useRef<PlayerRef>(null);
  return <>
    <input type="file" accept=".zip" onChange={e => setFile(e.target.files?.[0] ?? null)} />
    <VideoArchivePlayer source={file} ref={player} controls loop={false}
      onError={error => console.error(error)} />
    <button onClick={() => player.current?.seekTo(0)}>Restart</button>
  </>;
}
```

`source` accepts a `File`/`Blob`, `Uint8Array`, `ArrayBuffer`, or `null` to close.
Set `interactiveStops` to honor the project's pause markers during playback.
Keep the source object stable between renders. The component validates JSON and
media checksums, owns Blob URLs, rejects stale loads, and releases media when
replaced, closed or unmounted. It works under React Strict Mode. The forwarded
`PlayerRef` provides play, pause, seeking and frame/play/pause/ended events.

Props include `controls`, `loop`, `autoPlay`, `style`, `registry`, `fallback`,
`renderError`, `renderMissingRenderers`, `onReady` and `onError`. `onReady` reports
a validated archive; required renderer versions may still need to be installed.
The component owns that archive's lifetime: do not call its `dispose` yourself.
The host controls file selection, layout, styling and localized status messages.
No CSS, branding, localStorage, account, editor or local-server configuration is
injected into the host application.

## JSON documents and custom interfaces

```tsx
import {VideoPlayer, VideoThumbnail} from '@prompthon/promeo-player';

<VideoPlayer document={document} resolveAsset={resolvePinnedAsset} registry={registry} />;
<VideoThumbnail document={document} resolveAsset={resolvePinnedAsset} registry={registry} frame={30} />;
```

The resolver is synchronous; the host obtains and refreshes version-pinned asset
URLs before mounting. `VideoPlayer` and `VideoThumbnail` preserve the renderer's
existing API. Existing `@prompthon/promeo-renderer/player` and `/archive` imports
remain compatible.

For a custom React interface, `useVideoArchive()` returns `status`, `source`,
`loaded`, `error`, `open(source)` and `close()`. `loaded` holds `{playback, source,
key}`; use its `key` to remount a Player for a newly opened package. A failed
replacement retains the previous loaded package. `open` returns the new loaded
package or `null` for failed, superseded or closed reads. Read `error` from the
hook to display a failure. Unmounting closes the session automatically.

```tsx
const archive = useVideoArchive();
// File picker: void archive.open(file)
// Close button: archive.close()
const opened = archive.loaded;
return opened ? <VideoPlayer key={opened.key}
  document={opened.playback.document}
  resolveAsset={opened.playback.resolveAsset} /> : null;
```

For non-React integrations, `@prompthon/promeo-player/archive` exports
`VideoArchiveSession` with the same `open`, `close`, `getSnapshot` and `subscribe`
API, plus `readVideoArchive` and `createArchivePlayback`. This entry imports no
React. Call `close()` and unsubscribe when destroying a custom session. When
using the lower-level `createArchivePlayback`, call `dispose()` yourself.

## Install and extend

Install the published Player with React and React DOM 19. The [source workspace
instructions](../../README.md#build-from-source) also show how to run the player
example with the synthetic Signal Study archive. The player depends on the
shared contracts and renderer. Browser bundles exclude Node export code. You
can omit the renderer's optional Node dependencies when appropriate.

Install any custom renderer extension in the host and pass its `id@version`
registry explicitly. Missing versions are reported; archived source is never
evaluated or installed. Fetching remote packages, media authorization, export
services and publication remain host responsibilities. MP4 export is provided
separately by the optional local host.

The Player source is Apache-2.0. Remotion has its own license.
