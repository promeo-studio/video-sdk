# Promeo approved logo

Selected design: C1-Left, B (从中缝切入). Approved in the design review on 2026-12-23.

The original vector paths and colors are preserved. This directory is the canonical source for distribution. The source is exports/Promeo-Logo-Review/C1-Left/B-Spine.

- promeo.svg — mint green symbol
- promeo-Ink.svg — dark symbol
- promeo-Dark-Lockup.svg / promeo-Light-Lockup.svg — full wordmark
- promeo-16.svg and PNG sizes 16, 32, 64, 128, 256, 512, 1024 — icon assets

- Promeo.icns and Promeo.ico — macOS and Windows application icons
- promeo-icon.svg — scalable icon with dark background

## Project files

Both `.prv` and `.promeo` use the folded document icon. They share one project format, so the artwork has no extension label.

- `promeo-document.svg` uses the approved symbol on a folded sheet with a playback position indicator.
- `promeo-document-small.svg` keeps the larger mark and fold at 16 and 32 pixels.
- `PromeoDocument.icns` and `PromeoDocument.ico` contain the native macOS and Windows sizes.

Run `python3 wrapper/sync-icons.py` from the SDK on macOS after changing the masters. It uses Swift and AppKit to render the document resources, packs both icon families and copies them to the encoder.
