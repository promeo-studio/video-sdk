import { projectData, scenes } from "./graph.js";
import type {
  InteractionMarker,
  ResolvedInteractionMarker,
  ScenePlacement,
  VideoGraph,
} from "./types.js";

export function resolveInteractionMarkers(graph: VideoGraph, placements?: ScenePlacement[]) {
  const stops: ResolvedInteractionMarker[] = [];
  const stranded: InteractionMarker[] = [];
  const markers = Object.values(projectData(graph).interactionMarkers ?? {});
  if (markers.length) {
    const owners = new Map((placements ?? scenes(graph)).map((scene) => [scene.issue.id, scene]));
    for (const marker of markers) {
      const owner = owners.get(marker.sceneId);
      if (owner?.hasVideo && marker.localFrame >= 0 && marker.localFrame < owner.data.durationInFrames) {
        stops.push({ ...marker, frame: owner.startFrame + marker.localFrame });
      } else {
        stranded.push(marker);
      }
    }
    stops.sort((a, b) => a.frame - b.frame || a.id.localeCompare(b.id));
  }
  return { stops, stranded };
}
