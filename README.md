# Promeo Video SDK

Promeo is an open-source video editor built for AI workflows. The SDK provides a React timeline editor and a portable player for editable video projects.

## Player SDK

Install the published package with React 19.

```sh
npm install @prompthon/video-player@0.1.0 react@19 react-dom@19
```

```tsx
import { VideoArchivePlayer } from "@prompthon/video-player";

export function Preview({ project }: { project: File }) {
  return <VideoArchivePlayer source={project} controls />;
}
```

The package also exposes a React-free archive API at `@prompthon/video-player/archive`. The archive reader checks the document and media integrity before opening the project.

## Video Editor UI

Install the published editor and contracts packages with React 19.

```sh
npm install @prompthon/video-editor-ui@0.2.1 @prompthon/video-contracts@0.1.0 react@19 react-dom@19
```

```tsx
import { createDocument } from "@prompthon/video-contracts";
import { VideoEditor } from "@prompthon/video-editor-ui";
import "@prompthon/video-editor-ui/styles.css";

const project = createDocument("First cut");

export function Editor() {
  return <VideoEditor initial={project} defaultLocale="en" />;
}
```

The editor supports browser-local drafts. To connect your own persistence and media services, supply a [StudioHost](packages/studio-core/README.md). Host setup and transports are documented in the [Editor UI README](packages/editor-ui/README.md).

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

The Player and Editor share the version 1 document format and `.prompthon.zip` project archives. Prompthon Community is an integration partner. Its existing npm packages remain available under `@prompthon`.

The SDK source is [Apache-2.0](LICENSE) and retains the original copyright notices. Remotion is a separate dependency distributed under [its own license](https://www.remotion.dev/docs/license).
