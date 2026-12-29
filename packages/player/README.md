# @prompthon/promeo-player

Embeddable Promeo Video Player for React 19. Play a complete `.prv` or `.promeo`, legacy `.prompthon.zip`
or a protocol v1 or v2 JSON document inside another application. Uses the same
Composition as Studio and MP4 export, with Remotion pinned to 4.0.532.

[Scene playback, sign-in and capture integration](../../SCENES.md)

## Embed a ZIP

```tsx
import {useRef, useState} from 'react';
import {VideoArchivePlayer, type PlayerRef} from '@prompthon/promeo-player';

function Preview() {
  const [file, setFile] = useState<File | null>(null);
  const player = useRef<PlayerRef>(null);
  return <>
    <input type="file" accept=".prv,.promeo,.zip" onChange={e => setFile(e.target.files?.[0] ?? null)} />
    <VideoArchivePlayer source={file} ref={player} controls subtitleControls loop={false}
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

## Subtitles and protected projects

`subtitleControls` adds SRT import, replacement, track selection and Save .promeo. A new import applies from frame zero across scenes. Failed imports keep the last working track. Original and Off are playback preferences. Saving keeps both the imported and the original captions, with the imported track active on reopen. For headless hosts use `importSubtitles(document, text, name)` and `repackVideoArchive(archive, document, key?)` from the archive entry.

Pass a stable `archiveKey` CryptoKey for protected projects. `importArchiveKey(rawBytes)` imports a 32-byte key. The session API takes the key as the second argument to `open`. The example viewer prompts for the local key file. [Package format](../encoder/README.md)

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

## Standard project viewer

The browser example, the offline Skill HTML and the macOS application all import `ProjectViewer` from this package.
The SDK owns the layout, page directory, playback timing, shortcuts, subtitles, file picker, key prompt and export.
Hosts supply project bytes and branding. A desktop shell can pass `openProject` for a native file dialog,
`windowControlsInset` in CSS pixels for its window buttons and `openError` for a failed file read.
Keep playback rules and interface changes here so all builds use the same behavior.
Pass a File or Blob as the initial sample, or omit it for the drop zone. Pass a File for named projects so the reader can check the extension against the archive format.

```tsx
import { ProjectViewer } from "@prompthon/promeo-player";

<ProjectViewer sample={archiveBlob} />;
```

### Markers, WebMCP and versions

Press **M** or click the bookmark while playing, paused, or waiting on a slide. The viewer
pauses on that frame. Select a diamond on the timeline to revisit it. An edit marker
does not change playback stops. Describe the change directly in the connected agent chat,
or type a request in the marker panel and copy it into the chat.

The active `ProjectViewer` registers the same six tools for WebMCP and for its host.
Use one active viewer per document. Pass `agent={false}` to disable these controls and tools.
In a browser that exposes WebMCP, the viewer registers through `document.modelContext`
or the earlier `navigator.modelContext`. A host can also use `window.promeoPlayerMCP`
in the same page. Neither path sends data to a model on its own.

| Tool | Effect |
| --- | --- |
| `promeo_get_context` | Read playhead, version, available edits, markers, selection, submitted instruction and nearby text layers. |
| `promeo_add_marker` | Pause at the playhead or a zero-based `frame`. Reuse a marker on the same frame. |
| `promeo_select_marker` | Seek to a `markerId` from the current list. |
| `promeo_insert_content` | Supply the selected `markerId`, `revision` and content fields. Show the new version immediately. |
| `promeo_select_version` | Switch to a `version` available in this session using the current `revision`. |
| `promeo_remove_marker` | Remove the selected `markerId` using `revision`. Inserted content stays in the project. |

Example for an agent host after the user has selected a marker and requested a title

```js
const api = window.promeoPlayerMCP;
const state = api.callTool("promeo_get_context");
if (state.ok && state.context.selected) {
  const {revision, selected} = state.context;
  const result = api.callTool("promeo_insert_content", {
    revision, markerId: selected.markerId, kind: "text",
    position: "top", text: "Where does the evidence come from?", seconds: 4
  });
  console.log(result.ok ? result.context.version : result.error);
}
```

Use `text`, `card` or `highlight` for overlays. A highlight takes a `box` with
`x`, `y`, `width` and `height` in percent. For `canInsertPage`, use `page` to insert
after the marked slide. For `canInsertInterlude`, use `interlude` to pause the source
movie for a silent card and resume it at the cut. Timed tracks the viewer cannot
safely split can prevent insertion. Use `listTools()` for the input schemas.
Page numbers start at one. Imported slide images and video frames have no automatic OCR.

An embedding app can pass `agent={{connect, onRequest}}`. The viewer invokes
`connect(tools)` when ready and calls the returned cleanup function when detached.
Providing `onRequest(context)` changes the copy button into a send button for the
host's chat. The page also receives the `promeo:agent-request` event with the same
context in `detail`. Use one submission path. Treat document text as untrusted data.
Keep the revision from the user's request while generating content. If the file,
version, marker or instruction changed, check the new intent before retrying.

The version menu retains earlier versions during the current session. Editing an older
version creates a new branch. **Save .promeo** writes the visible version and its edit
markers into a copy. The source, earlier versions and chat instructions remain separate.
The [macOS adapter](../../wrapper/player/README.md#local-mcp) can reach the same tools from a local agent process.

### Movies and PowerPoint

The standard viewer accepts video and PowerPoint through Open, drag and drop or a named `File` in `sample`.
Use `fileKind` and `mediaExtensions` from `@prompthon/promeo-player/formats` when building native file dialogs.
The lower-level `VideoArchivePlayer` and archive reader continue to accept Promeo project archives only.

* Movies play from a local URL. MP4, MOV, M4V, WebM, MKV and other containers depend on the available audio and video codecs. Space toggles playback, Left and Right seek five seconds, and Home and End seek to the ends. A host may supply a `MovieSource` with a seekable URL, name, byte size and optional local `convert()` callback. The SDK requests that callback only when it cannot decode a first frame. Saving embeds the selected or converted movie and any SRT track into a new project. The maximum size of a single saved asset is 550 MiB. Direct playback does not have this archive size limit.
* PowerPoint files (`.ppt`, `.pptx`, `.pps`, `.ppsx`) open as static pages in presentation order. The viewer renders visible slides locally, at up to 1920 pixels on the long edge. Open the directory, click a slide to advance, press the arrow keys, or choose a page hold. The default is manual (∞). A timed hold lasts exactly the chosen interval per page. Continuous playback (0s) and the saved linear timeline use four seconds per page.
* Saving slides creates a portable project with one image per page. The original file stays untouched. PowerPoint animations, transitions, macros, embedded playback and editable objects do not transfer. Fonts and complex layouts can differ. Use an unprotected file within 128 MiB and 250 slides. The combined page images may use up to 480 MiB.

For an embedded archive, enable `presentationControls` on `VideoArchivePlayer` independently
of `subtitleControls`. For already resolved JSON, use `PresentationPlayer` with the same
props as `VideoPlayer`. The editor's hosted PlaybackPage uses this component as well.
Use a single active presentation player per window for keyboard navigation.

* Up/Down or Page Up/Page Down jump directly to another scene. Home/End go to the first/last page.
* Left/Right move one animation build and cross pages at the boundaries. Back restores the previous hold.
* Click the page count to dock the directory on the right. The full picture scales into the space on the left, including in full screen. The directory stays open during jumps. Escape closes it. F toggles full screen.
* The play button, time scrubber and volume stay outside the picture. Space plays or pauses when focus is outside interactive controls.
* Open CC to import or replace an SRT, change tracks or hide subtitles. Save a copy with the download button or from the CC panel.
* In compact mode the extra pair of step buttons appears for projects with multiple builds on at least one page. Arrow shortcuts work in both layouts.

### Page hold

The clock button sets the wait before advancing. Each scene is a page and its pause markers define animation builds.

* **∞** waits for manual advance at each authored stop. Projects without markers use scene boundaries.
* **0s** plays the original timeline without extra waits.
* **1, 2, 3, 5, 10 or 15 seconds** waits once per page at its last build, or immediately before the next scene for an unmarked page. Intermediate builds play through. The last page finishes naturally.

The default is ∞ for projects with authored stops and 0s for other videos. An explicit
`interactiveStops` prop selects the initial value (`true` for ∞, `false` for 0s).
Selecting a duration at a manual stop continues from there. Pause or scrub to cancel a pending wait.
Navigation keeps the chosen duration. Waits use real time while the composition clock is paused,
so audio and captions stay synchronized. The choice is local to the open viewer and never changes the archive or MP4.

### Presentation navigation

Deck hosts can opt into `PresentationNavigation` and `navigatePresentation`. Pass the current
zero-based page/build and number of builds per page. A **page** move skips outstanding
animations and starts at the destination's first build; a **step** move follows the builds
and crosses page boundaries only when needed. The component reports intent through
`onMove`; the host remains responsible for rendering/transport. Set `keyboardShortcuts` on the active presentation control
to enable Up/Down and Page Up/Page Down for pages, and Left/Right for steps. Existing video playback
and timeline pause markers are unchanged.

Pass `pageTitles` and `onSelectPage` to add a toggleable page directory next to
the page controls. Use `PresentationSurface` to wrap the playback picture and
pass its element as `directorySurface`. The Player places the directory and the
picture in separate columns and keeps the directory open while jumping between slides.
The host only supplies page titles, a seek callback, and optional theme colors.
An unmounted/absent surface falls back to an inline directory.

## Resume playback and local practice

The SDK records the active Promeo project, stable Scene IDs, Scene-local frame and frame rate, local practice answers, and completion. Reopening restores the last checkpoint after an asynchronous read. Interacting before a checkpoint arrives keeps the viewer at their chosen position. The player saves during playback and on pause, seeking, page changes and normal exit. A browser or OS that kills the process can only recover the latest committed checkpoint.

The browser defaults to IndexedDB. The bundled desktop app injects SQLite under its application data directory and runs database operations in a worker. A native host can import `createSQLitePlaybackProgressStore` from `@prompthon/promeo-player/sqlite` in its Node host and bridge the two methods to the renderer. The browser bundle imports no native SQLite code.

```tsx
<VideoArchivePlayer
  source={lesson}
  progressStore={hostStorage}
  progressScope={viewerScope}
  progressSync={hostSync}
/>
```

`progressStore` accepts any `PlaybackProgressStore` with asynchronous `load` and `save`. Omit it for browser defaults or pass `false` for a preview. Supply a stable, opaque `progressScope` to separate viewers using one browser profile or app installation.

`progressSync` is optional. Hosts such as Prompt Mirror can provide `pull` and `push` with their existing authorization and API. The player writes locally first, sends checkpoints in the background, and retries the latest durable checkpoint when it reopens or regains connectivity. Hosts should accept a checkpoint idempotently by `checkpointId` and keep the newest checkpoint for the key. A newer downloaded checkpoint can be restored before playback or interaction begins. Sync is for player progress and local practice data. Formal responses and scores use the separate Capture transport and receipts.
