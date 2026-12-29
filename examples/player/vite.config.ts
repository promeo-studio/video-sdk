import { communityAuth } from "./dev-community.js";
import { defineConfig } from "vite";
import { readFileSync } from "node:fs";

export default defineConfig({
  build: { target: "es2022" },
  plugins: [communityAuth(), {
    name: "promeo-media-notices", apply: "build",
    generateBundle() {
      const fileName = "MediaNotices.txt";
      this.emitFile({ type: "asset", fileName, source: readFileSync("../../packages/player/dist/" + fileName) });
    },
  }],
  optimizeDeps: { include: ["@prompthon/promeo-player > pptxviewjs", "@prompthon/promeo-player > @file-viewer/ppt"] },
});
