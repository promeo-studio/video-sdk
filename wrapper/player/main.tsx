import React from "react";
import { createRoot } from "react-dom/client";
import { ProjectViewer, fileKind, type MovieSource, type SceneHost, type PlayerTools } from "@prompthon/promeo-player";
import logo from "../brand/promeo.svg?url";

declare global {
  interface Window {
    promeo: {
      open: () => void;
      capture: NonNullable<SceneHost["capture"]>;
      currentActor: () => Promise<string | null>;
      login: () => Promise<void>;
      connectAgent: (handler:PlayerTools["callTool"]) => () => void;
      convert: (url: string) => Promise<MovieSource>;
      onProject: (listener: (url: string, name: string, size: number) => void) => void;
    };
  }
}

const root = createRoot(document.getElementById("root")!);
const sceneHost = { capture: window.promeo.capture, accountName: "Prompthon", currentActor: window.promeo.currentActor, login: window.promeo.login };
const agent = {connect: (tools:PlayerTools) => window.promeo.connectAgent(tools.callTool)};
let request = 0;
function display(sample?: Blob | MovieSource, error?: string) {
  root.render(<ProjectViewer key={request} logo={logo} sample={sample} sceneHost={sceneHost} agent={agent} openProject={window.promeo.open}
    windowControlsInset={102} openError={error} />);
}
display();
window.promeo.onProject(async (url, name, size) => {
  const id = ++request;
  if (fileKind(name) === "video") {
    display({ name, url, size, convert: () => window.promeo.convert(url) });
    return;
  }
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error();
    const source = await response.blob();
    // Pass a File so the shared reader can enforce the metadata contract for both extensions.
    if (id === request) display(new File([source], name));
  } catch {
    if (id === request) display(undefined, "Could not read this file. Try opening it again.");
  }
});
