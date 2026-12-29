import { duration, id, projectData, segments, updateNode, type VideoDocument } from "@prompthon/promeo-contracts";
import { insertContent, checkContent } from "./insert-content.js";
import { positionAt, presentationTimeline } from "./presentation-timeline.js";

export interface EditMarker { id: string; frame: number }
type Version = {
  number: number; parent?: number; title: string; document: VideoDocument;
  markers: EditMarker[]; selected?: string; focus: number;
};
export type EditSnapshot = {
  current: Version;
  versions: Version[];
  revision: string;
  request?: string;
  panel?: "marker" | "versions";
  seek?: {frame: number};
};
type Transport = {frame(): number; pause(): void};

function initialVersion(document: VideoDocument): Version {
  const {playerEdits} = projectData(document.graph);
  const end = duration(document.graph);
  const markers: EditMarker[] = [];
  if (Array.isArray(playerEdits?.markers)) {
    for (const mark of playerEdits.markers.slice(0, 500)) {
      if (typeof mark?.id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(mark.id) &&
          Number.isInteger(mark.frame) && mark.frame >= 0 && mark.frame < end &&
          !markers.some(m => m.id === mark.id || m.frame === mark.frame))
        markers.push({id:mark.id, frame:mark.frame});
    }
  }
  const v = playerEdits?.version;
  const number = v && Number.isSafeInteger(v) && v > 0 && v < 1e9 ? v : 1;
  return {document, number, markers, title: projectData(document.graph).name, focus:0};
}

/** One store per open document. Neither the source bytes nor earlier versions are edited in place. */
export class EditSession {
  private state: EditSnapshot;
  private player?: Transport;
  private listeners = new Set<() => void>();
  constructor(document: VideoDocument) {
    const current = initialVersion(document);
    this.state = {current, versions:[current], revision:id()};
  }
  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  attach(player: Transport) {
    this.player = player;
    return () => { if (this.player === player) this.player = undefined; };
  }
  private publish(changes: Partial<EditSnapshot>) {
    this.state = {...this.state, ...changes};
    this.listeners.forEach(fn => fn());
  }
  private revise(current: Version, seek?: number, panel?: EditSnapshot["panel"]) {
    if(current.document.captureRelease) {
      const {captureRelease,...draft}=current.document;
      current={...current,document:draft};
    }
    const versions = this.state.versions.map(v => v.number === current.number ? current : v);
    if (!versions.some(v => v.number === current.number)) versions.push(current);
    this.publish({versions, current, panel, revision:id(), request:undefined,
      seek:seek === undefined ? undefined : {frame:seek}});
  }
  private ready() {
    if (!this.player) throw new Error("Player is not ready. Reopen the active file and read context.");
    return this.player;
  }
  panel(panel?: EditSnapshot["panel"]) { this.publish({panel}); }
  mark(frame?: number) {
    const player = this.ready();
    const {current} = this.state;
    const at = frame ?? player.frame();
    if (!Number.isInteger(at) || at < 0 || at >= duration(current.document.graph)) throw new Error("Frame outside this project.");
    const existing = current.markers.find(m => m.frame === at);
    if (existing) return this.select(existing.id);
    if (current.markers.length >= 500) throw new Error("Remove a marker before adding another.");
    const marker = {id:id(), frame:at};
    const markers = [...current.markers, marker].sort((a,b) => a.frame - b.frame);
    player.pause();
    this.revise({...current, markers, selected:marker.id, focus:at}, at, "marker");
  }
  select(markerId: string) {
    const {current} = this.state;
    const mark = current.markers.find(m => m.id === markerId);
    if (!mark) throw new Error("Unknown marker. Read the current list of markers.");
    this.ready().pause();
    if (current.selected === markerId) this.publish({panel:"marker", seek:{frame:mark.frame}});
    else this.revise({...current, selected:markerId, focus:mark.frame}, mark.frame, "marker");
  }
  remove() {
    const {current} = this.state;
    this.revise({...current, selected:undefined, markers:current.markers.filter(m=>m.id!==current.selected)});
  }
  request(text: string) {
    if (!this.state.current.selected || !text.trim() || text.length > 1200) throw new Error("Select a marker and enter a request.");
    this.publish({revision:id(), request:text.trim()});
    return this.context();
  }
  check(revision: unknown) {
    if (revision !== this.state.revision)
      throw new Error("The file, version, request or selection changed. Read promeo_get_context again.");
  }
  private append(document: VideoDocument, title: string, focus: number, markers: EditMarker[]) {
    const {current, versions} = this.state;
    const number = versions[versions.length - 1]!.number + 1;
    this.ready().pause();
    this.revise({document, title, markers, selected:current.selected, number, parent:current.number, focus}, focus);
  }
  subtitles(document: VideoDocument, name: string) {
    const {current} = this.state;
    if (!this.player || (!current.markers.length && this.state.versions.length === 1 && current.number === 1))
      this.revise({...current, document});
    else this.append(document, name, this.player.frame(), current.markers);
  }
  insert(args: Record<string, unknown>) {
    this.check(args.revision);
    const {current} = this.state;
    const marker = current.markers.find(m => m.id === args.markerId && m.id === current.selected);
    if (!marker) throw new Error("Select the target marker first.");
    const change = insertContent(current.document, marker.frame, checkContent(args));
    const markers = change.shift ? current.markers.map(m => m.id !== marker.id && m.frame >= change.frame
      ? {...m, frame:m.frame + change.shift} : m) : current.markers;
    this.append(change.document, change.title, change.frame, markers);
    return {startFrame:change.frame, durationInFrames:change.span};
  }
  switchTo(number: number) {
    const v = this.state.versions.find(v => v.number === number);
    if (!v) throw new Error("Unknown version. Read the versions of this session.");
    this.ready().pause();
    this.revise(v, v.focus);
  }
  forSave() {
    const {current:{document, markers, number}} = this.state;
    if (!markers.length && number === 1 && !("playerEdits" in projectData(document.graph))) return document;
    return updateNode(document, document.graph.rootIssueId, {playerEdits:{version:number, markers}});
  }
  context(requestedFrame?: number) {
    const {current, versions, revision, request} = this.state;
    const {graph} = current.document;
    const {name, fps, width, height} = projectData(graph);
    const timeline = presentationTimeline(graph);
    const describe = (frame: number) => {
      const p = positionAt(timeline, frame);
      return {frame, seconds:frame/fps, page:p.page+1, step:p.build+1, title:timeline.titles[p.page]?.slice(0,180)};
    };
    const selected = current.markers.find(m => m.id === current.selected);
    const frame = requestedFrame ?? this.ready().frame();
    const at = selected?.frame ?? frame;
    const visibleText = segments(graph).filter(s => s.layerData.visible && s.data.type === "text" &&
      s.startFrame <= at && at < s.endFrame && s.data.text).slice(-12).map(s => s.data.text.slice(0,300));
    return {name, fps, width, height, totalFrames:timeline.lastFrame + 1, pageCount:timeline.pages.length,
      canInsertPage:timeline.stills, canInsertInterlude:timeline.importedMovie,
      playhead:describe(frame), revision, version:current.number,
      versions:versions.map(({number, parent, title}) => ({number, parent, title})),
      markers:current.markers.map(m => ({...m})), visibleText,
      selected:selected ? {markerId:selected.id, ...describe(at), instruction:request ?? null} : null};
  }
}
