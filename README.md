# Promeo Video SDK

Promeo is an open-source video editor built for AI workflows. The SDK provides a React timeline editor and a portable player for editable video projects.

## Player SDK

Install the published package with React 19.

```sh
npm install @prompthon/promeo-player@0.1.2 react@19 react-dom@19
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
npm install @prompthon/promeo-editor-ui@0.3.1 @prompthon/promeo-contracts@0.1.2 react@19 react-dom@19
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

Run `pnpm dev:player` separately to open the Player example. Both examples use the synthetic Signal Study archive in `examples/`. The Player example also accepts a project selected from disk. For the source workbench shown on the website, use the source examples.

## Compatibility and license

The Player and Editor share the version 1 document format and `.prompthon.zip` project archives. Prompthon Community is an integration partner.

### Migrating from the original SDK names

The SDK stays in the `@prompthon` npm scope. Replace the old name with the corresponding new name in dependencies, imports, CSS imports and lockfiles. Migrate all SDK packages an app uses together. The project format does not change.

| Original package | New package |
| --- | --- |
| `@prompthon/video-contracts` | `@prompthon/promeo-contracts` |
| `@prompthon/video-renderer` | `@prompthon/promeo-renderer` |
| `@prompthon/video-player` | `@prompthon/promeo-player` |
| `@prompthon/video-editor-ui` | `@prompthon/promeo-editor-ui` |
| `@prompthon/video-studio-core` | `@prompthon/promeo-studio-core` |

The original npm versions remain installable for existing projects, but new SDK releases use the Promeo names.

The SDK source is [Apache-2.0](LICENSE) and retains the original copyright notices. Remotion is a separate dependency distributed under [its own license](https://www.remotion.dev/docs/license).
