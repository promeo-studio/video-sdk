# Promeo Player for Mac

The Electron shell opens the same `ProjectViewer` as the Web player and offline previews. The app bundles all UI assets and runs without a local server. macOS file associations and icons come from [file-type.json](../file-type.json).

## Build

Use Node 24 matching the target Mac’s architecture and pnpm 10.23.0. From the SDK root run

```sh
pnpm install --frozen-lockfile
pnpm build:mac
```

The packaging step fetches the pinned Electron release, stages the Vite output, signs the app ad hoc and verifies its signature. On Apple Silicon the result is `wrapper/player/dist/Promeo Player-darwin-arm64/Promeo Player.app`. The local signature is intended for development. A public release requires separate Developer ID signing and notarization.

## Open files

Copy the app to Applications and launch it. Finder can open `.prv` and `.promeo` with Promeo Player. The app also accepts legacy project ZIPs via Open (⌘O) or drag and drop. It does not register for generic ZIP files.

For movies and PowerPoint presentations use Finder → Open With → Promeo Player, ⌘O or drag and drop.
macOS lists the app as an alternate viewer. The association does not request ownership of these formats.
The [shared SDK](../../packages/player/README.md#movies-and-powerpoint) provides the controls, PowerPoint import and archive export.

Movies stream from disk using byte ranges. If native decoding fails, a local installation of FFmpeg
at `/opt/homebrew/bin/ffmpeg` or `/usr/local/bin/ffmpeg` can create a temporary H.264/AAC MP4.
Conversion needs free disk space and can take time. Switching files or closing the window removes
the temporary copy. FFmpeg is optional and distributed separately.

Both extensions map to `app.promeo.project`. The packaging step includes `PromeoDocument.icns` in the bundle’s Resources and references it in both the document declaration and the exported type. The Dock and Applications folder keep `Promeo.icns`. A project needs no copy of the icon inside its archive.

The main process handles Finder launches before and after the viewer is ready. Only the bundled interface and the selected file are available through the application protocol. The viewer receives a local URL and a filename and applies the same archive checks as Web. Project files contain data and media. Custom renderers must already be installed in the build.

[Playback, navigation and subtitles](../../packages/player/README.md#standard-project-viewer)

## Interactive projects

The Mac player opens [v2 Scene projects](../../SCENES.md) and legacy v1 presentations.
The page count opens the directory. In a nested project, select any parent in the
path to return to that scene. Only **Finish & return** completes a child project.

Capture scenes require a Community account. Choosing **Sign in** starts a separate,
sandboxed window at `https://prompthon.io/sign-in`. The main process checks
`/api/community/account` in the same in-memory browser session. The local viewer
receives only the actor ID. The project cannot supply an account URL. No account
request is made before the first sign-in attempt. Quit the app to clear the session.
Answers and scene progress stay in memory and are not written to the archive.

For local development, set `PROMEO_LOCAL_ACCOUNT_PORT` to the port of the
Community web app (normally 3303). The desktop app then uses the same sign-in
page and account API on localhost. It keeps its own in-memory session.

## Local MCP

Open a project in Promeo Player. Press **M** and tell a connected agent what to add.
The viewer registers [the SDK tools](../../packages/player/README.md#markers-webmcp-and-versions)
through WebMCP. The app also bundles a Node adapter for agents that use MCP over stdio.
The adapter needs only Node and the running app. Both paths act on the same open file.

For a client using `mcpServers`, replace both executable paths with their absolute paths on this Mac.

```json
{
  "mcpServers": {
    "promeo-player": {
      "command": "/absolute/path/to/node",
      "args": ["/Users/yourname/Applications/Promeo Player.app/Contents/Resources/promeo-mcp.cjs"]
    }
  }
}
```

Omit command-line arguments for stdio. To check the connection from a local shell, run

```sh
node "$HOME/Applications/Promeo Player.app/Contents/Resources/promeo-mcp.cjs" promeo_get_context
```

The optional second argument is a JSON object of tool inputs. The MCP tool manifest
is generated from the Player package at build time. The connection uses a Unix socket
inside the current macOS user's private application data directory. Processes running
as that user can read the open project's context and make reversible edits while it is
open. There is no network listener. Tools cannot open arbitrary paths or save to disk.
The user chooses **Save .promeo** to keep a copy. Closing the app ends the connection.
