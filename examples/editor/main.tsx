import React from "react";
import { createRoot } from "react-dom/client";
import { VideoEditor, importArchive } from "@prompthon/video-editor-ui";
import "@prompthon/video-editor-ui/styles.css";
import sampleUrl from "../signal-study.prompthon.zip?url";
import { upgradeSignalStudyDraft } from "./signal-study-draft.js";

const root = createRoot(document.getElementById("root")!);
const response = await fetch(sampleUrl);
if (!response.ok) throw new Error("The sample project could not be loaded.");
const sample = new File([await response.blob()], "signal-study.prompthon.zip");
const initial = await importArchive(sample);
// Let the editor open the original draft if storage is unavailable.
await upgradeSignalStudyDraft().catch(error => {
  console.warn("Could not update the saved Signal Study draft.", error);
});
root.render(<VideoEditor initial={initial} defaultLocale="en" />);
