import React from "react";
import { createRoot } from "react-dom/client";
import { VideoEditor, importArchive } from "@prompthon/promeo-editor-ui";
import "@prompthon/promeo-editor-ui/styles.css";
import sampleUrl from "../signal-study.prompthon.zip?url";
import sectionsUrl from "../interactive-sections.prompthon.zip?url";
import { upgradeSignalStudyDraft } from "./signal-study-draft.js";

const root = createRoot(document.getElementById("root")!);
const interactiveStops = new URLSearchParams(location.search).get("interactiveStops") === "1";
const response = await fetch(interactiveStops ? sectionsUrl : sampleUrl);
if (!response.ok) throw new Error("The sample project could not be loaded.");
const sample = new File([await response.blob()], interactiveStops ? "interactive-sections.prompthon.zip" : "signal-study.prompthon.zip");
const initial = await importArchive(sample);
// Let the editor open the original draft if storage is unavailable.
if (!interactiveStops) await upgradeSignalStudyDraft().catch(error => {
  console.warn("Could not update the saved Signal Study draft.", error);
});
root.render(<VideoEditor initial={initial} defaultLocale="en" interactiveStops={interactiveStops} />);
