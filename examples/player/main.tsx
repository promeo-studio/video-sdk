import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { VideoArchivePlayer } from "@prompthon/video-player";
import sampleUrl from "../signal-study.prompthon.zip?url";

const response = await fetch(sampleUrl);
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
        <VideoArchivePlayer source={archive} controls style={{ width: "100%" }} />
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<PlayerExample />);
