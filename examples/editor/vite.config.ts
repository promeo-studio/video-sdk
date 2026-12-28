import { defineConfig } from "vite";
import { communityAuth } from "../player/dev-community.js";

export default defineConfig({ build: { target: "es2022" }, plugins: [communityAuth()] });
