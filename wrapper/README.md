# Promeo wrapper

The wrapper owns the product's approved visual assets and desktop file identity.

- [brand/](brand/) contains the approved B mark, reverse-color mark, wordmarks, raster icons and Windows/macOS icon resources.
- [player/](player/README.md) packages the shared project viewer as a standalone Electron application for macOS.
- [file-type.json](file-type.json) records the shared file identity and format version.
- [Promeo format specification](../packages/encoder/README.md) describes the portable archive and encryption profiles.
- [Encoder implementation](../packages/encoder/src/index.ts) implements the public container contract.

Host applications use the same encoder, player and renderer packages. In `file-type.json`, each platform's `icon` identifies the project document, and `applicationIcon` identifies Promeo Player. Both `.prv` and `.promeo` share a document type. The Mac app registers it through its bundle. A Windows installer should point both extensions to the same ProgID and use the document ICO for its DefaultIcon. Ordinary ZIP associations stay unchanged.

The brand files are the canonical distribution assets. Run `python3 wrapper/sync-icons.py` from the SDK to refresh native icon resources and the encoder's generated icon copies on macOS.
