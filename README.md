# Promeo Video SDK

Promeo is an open-source video editor built for AI workflows. The SDK provides a React timeline editor and a portable player for editable video projects.

## Scene projects

[Portable v2 projects](SCENES.md) support reading pages, optional video panels, nested projects and authenticated responses. Try the [four-scene example](examples/scenes.promeo) in the local Player.

## Player SDK

Install the published package with React 19.

```sh
npm install @prompthon/promeo-player@0.1.0 react@19 react-dom@19
```

```tsx
import { VideoArchivePlayer } from "@prompthon/promeo-player";

export function Preview({ project }: { project: File }) {
  return <VideoArchivePlayer source={project} controls />;
}
```

The package also exposes a React-free archive API at `@prompthon/promeo-player/archive`. The archive reader checks the document and media integrity before opening the project.

## Video Editor UI

Install the published editor and contracts packages with React 19.

```sh
npm install @prompthon/promeo-editor-ui@0.2.1 @prompthon/promeo-contracts@0.1.0 react@19 react-dom@19
```

```tsx
import { createDocument } from "@prompthon/promeo-contracts";
import { VideoEditor } from "@prompthon/promeo-editor-ui";
import "@prompthon/promeo-editor-ui/styles.css";

const project = createDocument("First cut");

export function Editor() {
  return <VideoEditor initial={project} defaultLocale="en" />;
}
```

The editor supports browser-local drafts. To connect your own persistence and media services, supply a [StudioHost](packages/studio-core/README.md). Host setup and transports are documented in the [Editor UI README](packages/editor-ui/README.md).

### Interactive sections

Pass `interactiveStops` to `VideoEditor` and the corresponding `VideoPlayer`, `VideoArchivePlayer`, or `PlaybackPage`. Authors add a **Pause marker** at the playhead and choose its scene when two scenes overlap. **Next** resumes from the held frame. **Previous** returns to the preceding stop or the start. MP4 exports play straight through. Hosts can call `assertPublishableInteractionMarkers(graph)` before publishing a revision.

Install the interactive sections release with React 19.

```sh
npm install @prompthon/promeo-editor-ui@0.3.1 @prompthon/promeo-player@0.1.2 @prompthon/promeo-contracts@0.1.2 react@19 react-dom@19
```

Open either example with `?interactiveStops=1` to try the 30 fps project. The first stop falls eight seconds into a moving square and a continuous tone, during the overlap between the two scenes. The second stop is at nine seconds. [Editable example project](examples/interactive-sections.prompthon.zip)

## Build from source

Use Node 24 and pnpm 10.23.0.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm dev:editor
```

Run `pnpm dev:player` separately to open the Player example. Web, offline HTML and the [macOS app](wrapper/player/README.md) use the [same project viewer](packages/player/README.md#standard-project-viewer). Use Up/Down for pages, Left/Right for animation steps, and click the page count to jump to a scene. Continuous play runs through the same content. Both examples use the synthetic Signal Study archive in `examples/`. The Player example also accepts a project selected from disk. For a repeatable local preview, put `Talk.promeo` in the ignored `examples/player/local/` directory and open `/?sample=Talk` on the development server.

## Promeo projects and chat playback

The source workspace includes the [Promeo encoder and format specification](packages/encoder/README.md). Open a project with the Player example, import or replace a UTF-8 SRT file and save an editable copy. Enable the same controls in a host with `<VideoArchivePlayer source={file} subtitleControls />`.

## Compatibility and license

The Player and Editor read document formats v1, v2 and v3. See [Capture v3](CAPTURE.md). This source version supports `.prv` and `.promeo` projects and reads legacy `.prompthon.zip` archives. Prompthon Community is an integration partner. Its existing npm packages remain available under `@prompthon`.

The SDK source is [Apache-2.0](LICENSE) and retains the original copyright notices. Remotion is a separate dependency distributed under [its own license](https://www.remotion.dev/docs/license).

## Wrapper

The [wrapper](wrapper/README.md) maintains the approved brand assets, native file icons and shared `.prv` and `.promeo` file identity. Run `pnpm build:mac` on a Mac to package Promeo Player for the current architecture. The encoder package implements the container format.

For published packages and package naming, see the [published SDK guide](https://github.com/promeo-studio/video-sdk/tree/8379e2f80ebb2b4c7347a114ddfa0e35a6f8e712#readme).
