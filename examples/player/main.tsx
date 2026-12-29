import scenesUrl from "../scenes.promeo?url";
import React from "react";
import logo from "../../wrapper/brand/promeo.svg?url";
import { createRoot } from "react-dom/client";
import { ProjectViewer } from "@prompthon/promeo-player";
import sampleUrl from "../signal-study.prompthon.zip?url";
import sectionsUrl from "../interactive-sections.prompthon.zip?url";

const query = new URLSearchParams(location.search);
const name = import.meta.env.DEV && query.get("sample");
const local = name && /^[\w-]+$/.test(name) ? `${name}.promeo` : null;
const url = query.get("scenes") === "1" ? scenesUrl : local ? `./local/${local}`
  : query.get("interactiveStops") === "1" ? sectionsUrl : sampleUrl;
const response = await fetch(url);
const blob = response.ok ? await response.blob() : null;
const sample = local && blob ? new File([blob], local) : blob;

createRoot(document.getElementById("root")!).render(<ProjectViewer sample={sample} logo={logo} />);
