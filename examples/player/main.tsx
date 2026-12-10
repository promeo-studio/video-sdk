import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { VideoArchivePlayer } from "@prompthon/promeo-player";
import sampleUrl from "../signal-study.prompthon.zip?url";
import sectionsUrl from "../interactive-sections.prompthon.zip?url";

const interactiveStops = new URLSearchParams(location.search).get("interactiveStops") === "1";
const response = await fetch(interactiveStops ? sectionsUrl : sampleUrl);
if (!response.ok) throw new Error("The sample project could not be loaded.");
const sample = await response.blob();

function PlayerExample() {
  const [archive, setArchive] = useState<Blob>(sample);

  return (
    <main style={{ maxWidth: 960, margin: "48px auto", padding: "0 16px", fontFamily: "system-ui" }}>
      <h1>Promeo Player</h1>
      <p>Play the sample or choose an editable .prompthon.zip project.</p>
      <label>
        Project archive{" "}
        <input
          type="file"
          accept=".zip,application/zip"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) setArchive(file);
          }}
        />
      </label>
      <div style={{ marginTop: 24 }}>
        <VideoArchivePlayer source={archive} controls style={{ width: "100%" }}
          interactiveStops={interactiveStops} />
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<PlayerExample />);
