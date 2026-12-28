import assert from "node:assert/strict";
import test from "node:test";
import {createDocument, duration, importSubtitles, projectData, segments, subtitleTracks, type VideoDocument} from "../packages/contracts/src/index.js";
import {readVideoArchive, repackVideoArchive} from "../packages/encoder/src/index.js";
import {EditSession} from "../packages/player/src/edit-session.js";
import {mediaAsset, movieDocument, portableMovie, slideArchive} from "../packages/player/src/import-document.js";
import {presentationTimeline} from "../packages/player/src/presentation-timeline.js";
import {playerTools, registerPlayerTools} from "../packages/player/src/webmcp.js";

function harness(doc:VideoDocument = createDocument("QA"), frame = 43) {
  const editor = new EditSession(doc);
  let paused = false;
  editor.attach({frame:()=>frame, pause:()=>{ paused=true; }});
  editor.subscribe(()=>{ const seek=editor.snapshot().seek; if (seek) frame=seek.frame; });
  const tools = playerTools(editor);
  function call(name:string, input:Record<string,unknown> = {}) {
    const reply = tools.callTool("promeo_"+name, input);
    if (!reply.ok) throw new Error(reply.error);
    return reply.context;
  }
  function insert(args:Record<string,unknown>) {
    const ctx=call("get_context");
    return call("insert_content",{markerId:ctx.selected?.markerId, revision:ctx.revision, ...args});
  }
  return {editor, tools, call, insert, paused:()=>paused};
}

test("markers pause at the exact frame, independently of authored stops, and stay selectable", () => {
  const {editor, call, paused} = harness();
  const first=call("add_marker");
  assert.equal(paused(),true);
  assert.equal(first.selected?.frame,43);
  assert.equal(call("add_marker").markers.length,1);
  const second=call("add_marker",{frame:0});
  assert.deepEqual(second.markers.map(m=>m.frame),[0,43]);
  assert.equal(call("select_marker",{markerId:first.selected!.markerId}).playhead.frame,43);
  const {revision,selected}=editor.request("Put a heading here");
  assert.equal(call("get_context").selected?.instruction,"Put a heading here");
  const doc=editor.forSave();
  assert.equal(presentationTimeline(doc.graph).hasMarkers,false);
  assert(!JSON.stringify(doc).includes("Put a heading here"));
  assert.equal(call("remove_marker",{markerId:selected!.markerId,revision}).markers.length,1);
  assert.throws(()=>call("add_marker",{frame:first.totalFrames}),/outside/);
  assert.throws(()=>call("add_marker",{frame:1.1}),/outside/);
});

test("a marker reply reflects the destination even before the player commits its seek", () => {
  const editor = new EditSession(createDocument("Seek"));
  editor.attach({frame:()=>3, pause:()=>{}});
  const tools = playerTools(editor);
  const reply = tools.callTool("promeo_add_marker", {frame:25});
  assert(reply.ok);
  assert.equal(reply.context.playhead.frame,25);
  const selection = reply.context.selected!;
  const updated = editor.request("Add a table of contents");
  const result = tools.callTool("promeo_insert_content", {
    markerId:selection.markerId, revision:reply.context.revision, kind:"card", text:"Old content",
  });
  assert.equal(result.ok,false);
  assert.equal(editor.snapshot().revision,updated.revision);
  assert.equal(editor.snapshot().versions.length,1);
});

test("insertions create real layers and immutable versions, including branches", () => {
  const source=createDocument("My presentation");
  const {call,insert,editor}=harness(source);
  call("add_marker");
  const v2=insert({kind:"text",text:"First change",seconds:1.5});
  assert.equal(v2.version,2);
  assert.deepEqual(v2.visibleText,["First change"]);
  const clip=segments(editor.forSave().graph).find(s=>s.data.text==="First change")!;
  assert.equal(clip.startFrame,43);
  assert.equal(clip.data.durationInFrames,45);
  assert.equal(duration(editor.forSave().graph),duration(source.graph));
  assert.equal(segments(source.graph).length,0);
  const v1=call("select_version",{revision:v2.revision,version:1});
  assert.deepEqual(v1.visibleText,[]);
  const v3=insert({kind:"card",title:"Alternative",text:"Discuss"});
  assert.deepEqual(v3.versions.map(v=>[v.number,v.parent]),[[1,undefined],[2,1],[3,1]]);
  assert.deepEqual(call("select_version",{revision:v3.revision,version:2}).visibleText,["First change"]);
  assert.equal(new EditSession(editor.forSave()).snapshot().current.number,2);
});

test("stale, duplicate, unselected and invalid writes leave the visible document unchanged", () => {
  const {tools,call,insert,editor}=harness();
  const m=call("add_marker");
  const old={revision:m.revision,markerId:m.selected!.markerId,kind:"text",text:"example"};
  const n=call("add_marker",{frame:70});
  assert.equal(tools.callTool("promeo_insert_content",old).ok,false);
  assert.throws(()=>insert({kind:"text",text:"x",markerId:old.markerId}),/Select/);
  assert.throws(()=>insert({kind:"text",text:"x",color:"url(unsafe)"}),/color/);
  assert.throws(()=>insert({kind:"highlight",box:{x:0,y:0,width:101,height:20}}),/box/);
  assert.throws(()=>insert({kind:"card",text:"x",url:"https://example.com"}),/unknown/);
  assert.throws(()=>insert({kind:"page",text:"x"}),/slide deck/);
  assert.throws(()=>insert({kind:"interlude",text:"x"}),/plain imported movie/);
  assert.equal(editor.snapshot().revision,n.revision);
  const next={...old,markerId:n.selected!.markerId,revision:n.revision};
  call("insert_content",next);
  assert.throws(()=>call("insert_content",next),/changed/);
  assert.equal(editor.snapshot().versions.length,2);
  assert.equal(harness().tools.callTool("promeo_insert_content",next).ok,false);
});

test("a slide added after a marked page shifts later marks and subtitles, while keeping manual navigation", async () => {
  const pages=await Promise.all(["A","B","C"].map(async title=>{
    const bytes=new TextEncoder().encode(title);
    return {title,bytes,asset:await mediaAsset(bytes,title+".png","image/png")};
  }));
  const original=slideArchive("Deck.pptx",1920,1080,pages,"en");
  const {call,insert,editor}=harness(importSubtitles(original.document,"1\n00:00:07,000 --> 00:00:09,000\nA cue"));
  call("add_marker",{frame:240});
  call("add_marker",{frame:120});
  insert({kind:"highlight",box:{x:5,y:10,width:80,height:35}});
  const ctx=insert({kind:"page",title:"New",text:"Talk",seconds:2});
  assert.equal(ctx.canInsertPage,true);
  assert.equal(ctx.playhead.page,3);
  assert.deepEqual(ctx.markers.map(m=>m.frame),[120,300]);
  const saved=await readVideoArchive(await repackVideoArchive(original,editor.forSave()));
  const timeline=presentationTimeline(saved.document.graph);
  assert.deepEqual(timeline.titles,["A","B","New","C"]);
  assert.deepEqual(timeline.holds.map(s=>s.frame),[0,120,240,300]);
  assert(timeline.stills);
  const track=subtitleTracks(segments(saved.document.graph)).imported[0]!;
  assert.deepEqual(Object.values(track.data.cues).map(c=>[c.startFrame,c.endFrame]),[[210,240],[300,330]]);
  assert.equal(projectData(original.document.graph).name,"Deck.pptx");
  assert.equal(saved.assets.size,3);
});

test("a movie interlude splits at the marked frame, resumes the correct source time and saves one asset", async () => {
  const {document,segmentId}=movieDocument("Demo.mp4",1280,720,10,"en");
  const {editor,call,insert}=harness(importSubtitles(document,"1\n00:00:04,000 --> 00:00:05,000\nA cue"));
  call("add_marker",{frame:145});
  call("add_marker",{frame:90});
  const edit=insert({kind:"interlude",text:"Cut",seconds:2});
  assert.equal(edit.totalFrames,360);
  assert.deepEqual(edit.markers.map(m=>m.frame),[90,205]);
  assert(edit.canInsertInterlude);
  const archive=await portableMovie(editor.forSave(),segmentId,new Blob(["movie"],{type:"video/mp4"}),"Demo.mp4",10);
  const copy=await readVideoArchive(await repackVideoArchive(archive));
  const clips=segments(copy.document.graph);
  assert.equal(copy.assets.size,1);
  assert.doesNotMatch(JSON.stringify(copy.document),/local-movie/);
  const movies=clips.filter(s=>s.data.type==="video").sort((a,b)=>a.startFrame-b.startFrame);
  assert.deepEqual(movies.map(s=>[s.startFrame,s.endFrame,s.data.sourceStartSeconds]),[[0,90,0],[150,360,3]]);
  assert.equal(Object.values(subtitleTracks(clips).imported[0]!.data.cues)[0]!.startFrame,180);
  assert.equal(duration(document.graph),300);
});

test("WebMCP registers one set per open session, rejects cancelled calls, and revokes old handles", async t => {
  const registrations=new Map<string,any>();
  const modelContext={registerTool(tool:any,{signal}:{signal:AbortSignal}){
    registrations.set(tool.name,tool);
    signal.addEventListener("abort",()=>registrations.delete(tool.name));
  }};
  for (const key of ["window","document"] as const) {
    Object.defineProperty(globalThis,key,{configurable:true,value:key==="window"?{}:{modelContext}});
    t.after(()=>{Reflect.deleteProperty(globalThis,key);});
  }
  const {editor}=harness();
  const dispose=registerPlayerTools(editor);
  assert.equal(registrations.size,6);
  const mark=registrations.get("promeo_add_marker");
  assert.equal((await mark.execute({}, {signal:AbortSignal.abort()})).ok,false);
  assert.equal((await mark.execute({})).context.selected.frame,43);
  dispose();
  assert.equal(registrations.size,0);
  assert.equal((await mark.execute({})).ok,false);
});
