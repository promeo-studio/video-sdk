import { copyFile, cp } from "node:fs/promises";
await copyFile(
  new URL("src/styles.css", import.meta.url),
  new URL("dist/styles.css", import.meta.url),
);
await cp(
  new URL("src/brand/", import.meta.url),
  new URL("dist/brand/", import.meta.url),
  { recursive: true },
);
