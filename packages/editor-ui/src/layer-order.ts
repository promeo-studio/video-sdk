import { nodeData, setNodeData, VIDEO_KINDS, type LayerData, type VideoDocument, type VideoGraph, type VideoIssue } from "@prompthon/promeo-contracts";

export interface LayerDrop {
  source: string;
  target: string;
  side: "before" | "after";
}

export function timelineLayers(graph: VideoGraph) {
  return graph.issues.filter(issue => issue.kind === VIDEO_KINDS.layer)
    .sort((a, b) => nodeData<LayerData>(b).order - nodeData<LayerData>(a).order || b.id.localeCompare(a.id));
}

export function layerParents(graph: VideoGraph) {
  return new Map(graph.edges.map(edge => [edge.prerequisiteId, edge.dependentId]));
}

export function projectLayerOrder(layers: VideoIssue[], parents: ReadonlyMap<string, string>, drop: LayerDrop) {
  const parent = parents.get(drop.source);
  if (!parent || parents.get(drop.target) !== parent || drop.source === drop.target) return layers;
  const siblings = layers.filter(layer => parents.get(layer.id) === parent);
  const source = siblings.find(layer => layer.id === drop.source);
  if (!source) return layers;
  const arranged = siblings.filter(layer => layer.id !== drop.source);
  const target = arranged.findIndex(layer => layer.id === drop.target);
  if (target === -1) return layers;
  arranged.splice(target + (drop.side === "after" ? 1 : 0), 0, source);
  if (arranged.every((layer, index) => layer === siblings[index])) return layers;

  let index = 0;
  return layers.map(layer => parents.get(layer.id) === parent ? arranged[index++]! : layer);
}

export function reorderLayer(document: VideoDocument, drop: LayerDrop) {
  const layers = timelineLayers(document.graph);
  const arranged = projectLayerOrder(layers, layerParents(document.graph), drop);
  if (arranged === layers) return document;
  const orders = layers.map(layer => nodeData<LayerData>(layer).order);
  // Older projects can have duplicate sort keys. Normalize those keys in the
  // current display order before assigning them to the rearranged Layers.
  const distinct = new Set(orders).size === orders.length;
  const orderById = new Map(arranged.map((layer, index) => [layer.id, distinct ? orders[index]! : layers.length - index]));
  const issues = document.graph.issues.map(issue => {
    const order = orderById.get(issue.id);
    if (order === undefined) return issue;
    const data = nodeData<LayerData>(issue);
    return order === data.order ? issue : setNodeData(issue, { ...data, order });
  });
  return { ...document, graph: { ...document.graph, issues } };
}
