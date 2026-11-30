import React from "react";
import { createRoot } from "react-dom/client";
import { VideoEditor, importArchive } from "@prompthon/video-editor-ui";
import "@prompthon/video-editor-ui/styles.css";
import sampleUrl from "../signal-study.prompthon.zip?url";

const root = createRoot(document.getElementById("root")!);
const response = await fetch(sampleUrl);
if (!response.ok) throw new Error("The sample project could not be loaded.");
const sample = new File([await response.blob()], "signal-study.prompthon.zip");
root.render(<VideoEditor initial={await importArchive(sample)} defaultLocale="en" />);
