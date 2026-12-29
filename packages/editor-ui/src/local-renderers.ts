import { useEffect, useState, useMemo } from "react";
import React from "react";
import * as jsx from "react/jsx-runtime";
import * as jsxDev from "react/jsx-dev-runtime";
import * as reactDom from "react-dom";
import * as reactDomClient from "react-dom/client";
import * as remotion from "remotion";
import * as noReact from "remotion/no-react";
import type { RendererRegistry } from "@prompthon/promeo-renderer";
import { jsonRequest } from "./transport.js";
export function useLocalRenderers(
  base: string,
  revision: unknown,
  provided?: RendererRegistry,
) {
  const [installed, setInstalled] = useState<RendererRegistry>({}),
    [error, setError] = useState("");
  useEffect(() => {
    if (!revision) return;
    let active = true;
    void (async () => {
      const manifest = await jsonRequest<{
        hash: string;
        items: Array<{ key: string }>;
      }>(`${base}/api/video-local/renderers`);
      if (!manifest.items.length) {
        if (active) {
          setInstalled({});
          setError("");
        }
        return;
      }
      const url = new URL(
        `${base}/api/video-local/renderers/${manifest.hash}.js`,
        location.href,
      ).href;
      const module = await import(
          /* webpackIgnore: true */ /* @vite-ignore */ url
        ),
        registry = module.default({
          react: React,
          jsx,
          jsxDev,
          reactDom,
          reactDomClient,
          remotion,
          noReact,
        });
      if (active) {
        setInstalled(registry);
        setError("");
      }
    })().catch((e) => {
      if (active) setError(e.message);
    });
    return () => {
      active = false;
    };
  }, [base, revision]);
  return {
    registry: useMemo(
      () => ({ ...provided, ...installed }),
      [provided, installed],
    ),
    error,
  };
}
