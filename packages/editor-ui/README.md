# @prompthon/promeo-editor-ui

The same React 19 Editor runs in Community and in the independent local App.
Import `@prompthon/promeo-editor-ui/styles.css`. Browser entry points contain no
SQLite, filesystem, AWS credential provider or encoding worker.

```tsx
import {LocalWorkspace, VideoEditor} from '@prompthon/promeo-editor-ui';
import '@prompthon/promeo-editor-ui/styles.css';

// Complete local project chooser. Proxy /api/video-local to the local Node service.
<LocalWorkspace defaultLocale="en" />

// Or supply independent persistence, media and export ports.
<VideoEditor initial={document} host={studioHost}
  locale={locale} onLocaleChange={setLocale} />
```

`StudioHost` is exported from `@prompthon/promeo-studio-core`; it supplies
`projects`, `assets`, optional `exports`, a stable workspace/account `scope`, and
explicit capabilities. Local projects have `teamId: null`; do not invent a Team.
`createLocalHost({base, scope, binding})` connects those ports to the local Node
API. Initialize the service cookie with `/api/video-local/health` first. If the UI
uses a separate loopback origin, allow that exact origin when starting the service.

`locale` controls the UI; `defaultLocale` initializes it. Without either, Chinese
systems use `zh-CN`, other systems use `en`. The language switch remembers the
manual selection. `onLocaleChange` supports host persistence. Language changes do
not mutate project text, captions, history, selection or the playhead.

`StudioWorkspace`, `StudioTransport`, `CommunityTransport` and `localExportBase`
remain supported for existing Community integrations. `allowLocal` on the older
workspace exposes its earlier IndexedDB drafts; these are distinct from durable
SQLite projects. The new `LocalWorkspace` can import earlier drafts from the same
browser origin without deleting them. The readonly Player remains in the renderer
package, independently of the Editor and service.

Set `interactiveStops` on the editor and its corresponding playback page to
enable scene-owned pause markers. Use `assertPublishableInteractionMarkers`
from `@prompthon/promeo-contracts` to reject unresolved markers before publication.
