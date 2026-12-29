import React, { useEffect, useMemo, useRef, useState } from "react";
import { Film, FolderOpen, Plus, Search, Settings as SettingsIcon } from "lucide-react";
import type { RendererRegistry } from "@prompthon/promeo-renderer";
import { createDocument, diffGraph, projectData, scenes, segments, updateNode, type AssetRef, type VideoDocument } from "@prompthon/promeo-contracts";
import type { LocalWorkspaceInfo, ProjectSummary, SequenceGroup, StorageBinding, StudioHost } from "@prompthon/promeo-studio-core";
import { VideoEditor } from "./editor.js";
import { createLocalEditorServices, createLocalHost } from "./host.js";
import { PromeoBrand } from "./brand.js";
import { jsonRequest } from "./transport.js";
import { I18nProvider, LocaleSwitcher, useI18n, type LocaleProps } from "./i18n.js";
import { LocalSettings } from "./local-settings.js";
import { saveProjectCopy } from "./local-copy.js";
import { download, importArchive } from "./archive.js";
import { useLocalRenderers } from "./local-renderers.js";
import { LegacyDrafts } from "./legacy-drafts.js";
import { WorkbenchSettings, useWorkbench } from "./workbench.js";
import { AssetPreview } from "./asset-preview.js";
import { createSequenceArchive, readSequenceArchive } from "./sequence-archive.js";
import { templateList, applyTemplate } from "./templates.js";

const presets = {
  "16:9": [1920, 1080],
  "9:16": [1080, 1920],
  "1:1": [1080, 1080],
  "4:5": [1080, 1350],
  "3:4": [1080, 1440],
} as const;
type Dimensions = { width: number; height: number; fps: number; background: string };
const defaults: Dimensions = { width: 1920, height: 1080, fps: 30, background: "#14161d" };
function blankProject(name: string, dimensions: Dimensions) {
  let doc = createDocument(name);
  doc = updateNode(doc, doc.graph.rootIssueId, { ...dimensions, name });
  const scene = scenes(doc.graph)[0]!;
  return updateNode(doc, scene.issue.id, { durationInFrames: Math.max(1, Math.round(dimensions.fps * 5)) });
}
function readRecent(key: string) {
  try { return JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, number>; } catch { return {}; }
}

type LocalWorkspaceProps = { base?: string; registry?: RendererRegistry; interactiveStops?: boolean };
export function LocalWorkspace(props: LocaleProps & LocalWorkspaceProps) {
  return <I18nProvider {...props}><LocalWorkspaceContent {...props} /></I18nProvider>;
}
function LocalWorkspaceContent({ base = "", registry, interactiveStops }: LocalWorkspaceProps) {
  const { t } = useI18n();
  const services = useMemo(() => createLocalEditorServices(base), [base]);
  const [info, setInfo] = useState<LocalWorkspaceInfo | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [groups, setGroups] = useState<SequenceGroup[]>([]);
  const [closedTabs, setClosedTabs] = useState<string[]>([]);
  const [toolsAvailable, setToolsAvailable] = useState(false);
  const [active, setActive] = useState<{ document: VideoDocument; summary: ProjectSummary } | null>(null);
  const [settings, setSettings] = useState(false);
  const [newProject, setNewProject] = useState(false);
  const [templates, setTemplates] = useState(false);
  const [workspaceError, setWorkspaceError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [mode, setMode] = useState("local");
  const [shape, setShape] = useState<keyof typeof presets | "custom">("16:9");
  const [dimensions, setDimensions] = useState<Dimensions>(defaults);
  const [copyFrom, setCopyFrom] = useState<ProjectSummary | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("recent");
  const [recent, setRecent] = useState<Record<string, number>>({});
  const input = useRef<HTMLInputElement>(null);
  const dragTab = useRef("");
  const localRenderers = useLocalRenderers(base, info, registry);
  const [view, setView] = useWorkbench(info?.id ?? "startup");
  const refresh = async () => {
    await jsonRequest(`${base}/api/video-local/health`);
    const [workspace, list] = await Promise.all([
      jsonRequest<LocalWorkspaceInfo>(`${base}/api/video-local/workspace`),
      jsonRequest<{ items: ProjectSummary[] }>(`${base}/api/video-local/projects`),
    ]);
    const groupList = await services.groups.list().catch((error: any) => {
      // The existing SDK can still open a previous-generation local host.
      if (error.status === 404) return null;
      throw error;
    });
    setWorkspaceError("");
    setInfo(workspace);
    setRecent(readRecent(`prompthon:studio-recent:${workspace.id}`));
    setProjects(list.items);
    setGroups(groupList?.items ?? []);
    setToolsAvailable(!!groupList);
    setMode(current => current === "local" || workspace.profiles.some(p => current === `s3:${p.id}`) ||
      workspace.connections.some(c => c.connected && current === `prompthon:${c.id}`) ? current : "local");
    return { projects: list.items, groups: groupList?.items ?? [] };
  };
  useEffect(() => { void refresh().catch(e => setWorkspaceError(e.message)); }, [base, services]);
  const binding = (): StorageBinding => mode.startsWith("s3:") ? { kind: "s3", profileId: mode.slice(3) } :
    mode.startsWith("prompthon:") ? { kind: "prompthon", connectionId: mode.slice(10) } : { kind: "local" };
  const selectedBinding = active?.summary.binding ?? binding();
  const selectedConnection = selectedBinding.kind === "prompthon" ? info?.connections.find(c => c.id === selectedBinding.connectionId) : undefined;
  const scope = active?.summary.scope ?? `${info?.id}:${mode}`;
  const host = useMemo(() => info ? createLocalHost({
    base, scope, binding: selectedBinding,
    projectUrl: active?.document.teamId && selectedConnection
      ? `${selectedConnection.origin}/video-editor/teams/${active.document.teamId}` : undefined,
  }) : null, [base, info?.id, scope, active?.summary.id, mode, selectedConnection?.origin, selectedConnection?.actorId]);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError("");
    try { await fn(); }
    catch (e) {
      setError((e as Error).message);
      if ((e as { code?: string }).code === "studio_sequence_conflict")
        await services.groups.list().then(list => setGroups(list.items)).catch(() => {});
    } finally { setBusy(false); }
  };
  const provider = (summary: ProjectSummary) => createLocalHost({ base, scope: summary.scope, binding: summary.binding });
  const remember = (id: string) => {
    const key = `prompthon:studio-recent:${info?.id}`;
    const next = { ...readRecent(key), [id]: Date.now() };
    setRecent(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
  };
  const open = async (id: string, list = projects) => {
    const summary = list.find(p => p.id === id);
    if (!summary) throw new Error("This sequence is unavailable.");
    const snapshot = await provider(summary).projects.get(id);
    remember(id);
    setClosedTabs(tabs => tabs.filter(tab => tab !== id));
    setActive({ document: snapshot.document, summary });
  };
  const finish = async (d: VideoDocument) => {
    const list = (await refresh()).projects;
    await open(d.projectId, list);
    setCopyFrom(null);
    setNewProject(false);
  };
  const group = groups.find(g => g.members.includes(active?.summary.id ?? ""));
  const saveGroup = async (input: SequenceGroup) => {
    const next = await services.groups.save(input);
    setGroups(current => [...current.filter(g => g.id !== next.id), next]);
    return next;
  };
  const makeSequence = async (save: () => Promise<boolean>, duplicate: boolean) => {
    if (!active || !host || selectedBinding.kind === "prompthon") return;
    const label = window.prompt(t("Sequence name"), duplicate ? `${active.summary.name} ${t("Copy")}` : `${t("Sequence")} ${(group?.members.length ?? 1) + 1}`);
    if (!label?.trim() || !await save()) return;
    const doc = (await host.projects.get(active.summary.id)).document;
    const next = duplicate ? (await saveProjectCopy(doc, label.trim(), selectedBinding, host, host)).document :
      (await host.projects.create({ name: label.trim(), binding: selectedBinding, requestId: crypto.randomUUID(),
        document: blankProject(label.trim(), projectData(doc.graph)) })).document;
    const current = group ?? { id: crypto.randomUUID(), revision: 0, title: active.summary.name, members: [active.summary.id] };
    await saveGroup({ ...current, members: [...current.members, next.projectId] });
    await finish(next);
  };
  const renameSequence = async (save: () => Promise<boolean>, summary: ProjectSummary) => {
    if (!await save()) return;
    const name = window.prompt(t("Sequence name"), summary.name)?.trim();
    if (!name || name === summary.name) return;
    const source = provider(summary);
    const snap = await source.projects.get(summary.id);
    const next = updateNode(snap.document, snap.document.graph.rootIssueId, { name });
    await source.projects.apply(summary.id, diffGraph(snap.document.graph, next.graph));
    await refresh();
  };
  const groupZip = async (save: () => Promise<boolean>) => {
    if (!group || !await save()) return;
    const members = [];
    for (const id of group.members) {
      const summary = projects.find(p => p.id === id);
      if (!summary) throw new Error("A sequence in this group is unavailable.");
      const host = provider(summary);
      members.push({ host, doc: (await host.projects.get(id)).document });
    }
    download(await createSequenceArchive(group.title, members), `${group.title}.prompthon-workspace.zip`);
  };
  const importFile = async (file: File) => {
    if (!host) return;
    const saveArchive = async (file: File, label?: string) => {
      const doc = await importArchive(file, host.scope);
      return (await saveProjectCopy(doc, label || projectData(doc.graph).name, binding(), host)).document;
    };
    if (/\.prompthon-workspace\.zip$/i.test(file.name)) {
      if (binding().kind === "prompthon") throw new Error("Import sequence collections into a local or own S3 workspace.");
      const archive = await readSequenceArchive(file);
      const members = [];
      for (const member of archive.members) members.push(await saveArchive(member));
      await saveGroup({ id: crypto.randomUUID(), revision: 0, title: archive.title, members: members.map(d => d.projectId) });
      await finish(members[0]!);
    } else await finish(await saveArchive(file, name.trim() || undefined));
  };
  const workspaceSettings = info ? <LocalSettings base={base} info={info} onRefresh={async () => { await refresh(); }} /> : undefined;
  if (active && host) return <VideoEditor interactiveStops={interactiveStops} key={active.summary.id} initial={active.document} host={host}
    registry={localRenderers.registry} editorServices={selectedBinding.kind === "prompthon" || !toolsAvailable ? undefined : services}
    workspaceSettings={workspaceSettings}
    onHome={() => { setActive(null); void refresh().catch(e => setError(e.message)); }}
    workspaceNavigation={selectedBinding.kind === "prompthon" || !toolsAvailable ? undefined : save => (
      <div className="vs-sequences">
        <div role="tablist" className="vs-sequence-tabs" aria-label={t("Sequences")}>
          {(group?.members ?? [active.summary.id]).filter(id => id === active.summary.id || !closedTabs.includes(id)).map(id => {
            const summary = projects.find(p => p.id === id);
            if (!summary) return null;
            return <button key={id} role="tab" aria-selected={id === active.summary.id} draggable={!!group}
              onDragStart={() => { dragTab.current = id; }}
              onDragOver={e => { if (dragTab.current && dragTab.current !== id) e.preventDefault(); }}
              onDrop={e => {
                e.preventDefault();
                const from = dragTab.current; dragTab.current = "";
                if (!group || !from || from === id || !group.members.includes(from)) return;
                const members = group.members.filter(x => x !== from);
                members.splice(members.indexOf(id), 0, from);
                void run(async () => { await saveGroup({ ...group, members }); });
              }}
              onClick={() => { if (id !== active.summary.id) void run(async () => { if (await save()) await open(id); }); }}
              onDoubleClick={() => void run(() => renameSequence(save, summary))}
              disabled={busy}>{summary.name}</button>;
          })}
        </div>
        <button type="button" disabled={busy} onClick={() => void run(() => makeSequence(save, false))}><Plus size={14} />{t("New sequence")}</button>
        <details className="vs-top-menu"><summary>{t("Sequences")}</summary><div>
          <button disabled={busy} onClick={() => void run(() => makeSequence(save, true))}>{t("Duplicate sequence")}</button>
          <button disabled={busy} onClick={() => void run(() => renameSequence(save, active.summary))}>{t("Rename sequence")}</button>
          {group && <>
            <button disabled={busy} onClick={() => void run(async () => {
              const title = window.prompt(t("Collection name"), group.title)?.trim();
              if (title) await saveGroup({ ...group, title });
            })}>{t("Rename collection")}</button>
            <button disabled={busy} onClick={() => void run(() => groupZip(save))}>{t("Export sequence collection")}</button>
            <button disabled={busy || !group.members.some(id => id !== active.summary.id && !closedTabs.includes(id))}
              onClick={() => void run(async () => {
                const next = group.members.find(id => id !== active.summary.id && !closedTabs.includes(id));
                if (!next || !await save()) return;
                const closing = active.summary.id;
                await open(next);
                setClosedTabs(values => [...values, closing]);
              })}>{t("Close sequence tab")}</button>
            {group.members.filter(id => closedTabs.includes(id)).map(id => <button key={id} disabled={busy}
              onClick={() => void run(async () => { if (await save()) await open(id); })}>
              {t("Reopen sequence")} · {projects.find(p => p.id === id)?.name ?? id}</button> )}

            <button disabled={busy} onClick={() => void run(async () => {
              if (!await save()) return;
              await saveGroup({ ...group, members: group.members.filter(id => id !== active.summary.id) });
            })}>{t("Move sequence out of collection")}</button>
          </>}
        </div></details>
        {busy && <span role="status">{t("Loading…")}</span>}
        {error && <span className="vs-error" role="alert">{t(error)} <button onClick={() => setError("")}>×</button></span>}
      </div>
    )} />;
  const groupsById = new Map(groups.flatMap(group => group.members.map(id => [id, group] as const)));
  const cards = projects.filter(p => !groupsById.has(p.id) || groupsById.get(p.id)?.members[0] === p.id)
    .filter(p => [p.name, groupsById.get(p.id)?.title, ...(groupsById.get(p.id)?.members ?? []).map(id => projects.find(p => p.id === id)?.name)]
      .some(n => n?.toLowerCase().includes(query.toLowerCase())))
    .sort((a, b) => sort === "name" ? (groupsById.get(a.id)?.title ?? a.name).localeCompare(groupsById.get(b.id)?.title ?? b.name) :
      sort === "modified" ? b.updatedAt.localeCompare(a.updatedAt) : (recent[b.id] ?? 0) - (recent[a.id] ?? 0) || b.updatedAt.localeCompare(a.updatedAt));
  const startNew = () => { setCopyFrom(null); setName(""); setShape("16:9"); setDimensions(defaults); setNewProject(true); };
  return <div className={`vs-home vs-studio-home theme-${view.theme}`}>
    <div className="vs-home-header"><PromeoBrand /><span className="vs-spacer" /><LocaleSwitcher />
      <button onClick={() => setSettings(!settings)}><SettingsIcon size={16} />{t(settings ? "Back" : "设置")}</button></div>
    {(error || workspaceError || localRenderers.error) && <p role="alert" className="vs-error">{t(error || workspaceError || localRenderers.error)}</p>}
    {settings && info ? <WorkbenchSettings settings={view} onChange={setView} services={toolsAvailable ? services : undefined} workspace={workspaceSettings} /> :
      <>
        <div className="vs-home-hero">
          <div><h1>{t("Projects")}</h1><p className="vs-muted">{t("Local workspace")} · {info?.directory ?? t("Loading…")}</p></div>
          <div className="vs-row">
            <button className="vs-primary" disabled={!host || busy} onClick={startNew}><Plus size={17} />{t("New project")}</button>
            <button disabled={!host || busy || binding().kind === "prompthon"} onClick={() => setTemplates(!templates)}>{t("模板")}</button>
            <button disabled={!host || busy} onClick={() => input.current?.click()}><FolderOpen size={16} />{t("Import project")}</button>
          </div>
        </div>
        <input ref={input} aria-label={t("Import project")} type="file" hidden accept=".prv,.promeo,.zip,.json" onChange={e => {
          const file = e.target.files?.[0]; e.target.value = "";
          if (file) void run(() => importFile(file));
        }} />
        {templates && host && <div className="vs-home-templates">
          {templateList.map(template => <button key={template.id} disabled={busy} onClick={() => void run(async () => {
            const label = t(template.name);
            const blank = blankProject(label, dimensions);
            const document = applyTemplate(blank, scenes(blank.graph)[0]!.issue.id, template.id);
            const created = await host.projects.create({ name: label, binding: binding(), document, requestId: crypto.randomUUID() });
            setTemplates(false);
            await finish(created.document);
          })}><span style={{ background: template.color }} />{t(template.name)}</button>)}
        </div>}
        {newProject && <form className="vs-new-project" onSubmit={event => {
          event.preventDefault();
          if (!host) return;
          void run(async () => {
            const label = name.trim() || t("My video");
            if (copyFrom) {
              const source = provider(copyFrom);
              await finish((await saveProjectCopy((await source.projects.get(copyFrom.id)).document, label, binding(), host, source)).document);
            } else await finish((await host.projects.create({
              name: label, binding: binding(), requestId: crypto.randomUUID(),
              ...(binding().kind !== "prompthon" ? { document: blankProject(label, dimensions) } : {}),
            })).document);
          });
        }}>
          <div className="vs-panel-title">{t(copyFrom ? "Save a copy" : "New project")}</div>
          <div className="vs-two">
            <label className="vs-field">{t("Project name")}<input aria-label={t("Project name")} autoFocus value={name} maxLength={240} onChange={e => setName(e.target.value)} /></label>
            <label className="vs-field">{t("Save location")}<select value={mode} onChange={e => setMode(e.target.value)}>
              <option value="local">{t("Local paths")}</option>
              {info?.profiles.map(p => <option key={p.id} value={`s3:${p.id}`}>{t("Own S3")} · {p.name}</option>)}
              {info?.connections.filter(c => c.connected).map(c => <option key={c.id} value={`prompthon:${c.id}`}>Prompthon · {c.actorId?.slice(0, 8)}</option>)}
            </select></label>
          </div>
          {!copyFrom && binding().kind !== "prompthon" && <>
            <label className="vs-field">{t("Aspect ratio")}<select value={shape} onChange={e => {
              const next = e.target.value as typeof shape; setShape(next);
              if (next !== "custom") setDimensions(value => ({ ...value, width: presets[next][0], height: presets[next][1] }));
            }}>
              {Object.keys(presets).map(p => <option key={p}>{p}</option>)}<option value="custom">{t("Custom")}</option>
            </select></label>
            <div className="vs-two">
              {(["width", "height"] as const).map(key => <label key={key} className="vs-field">{t(key)}
                <input type="number" required min={16} max={7680} value={dimensions[key]} onChange={e => {
                  setShape("custom"); setDimensions(value => ({ ...value, [key]: Number(e.target.value) }));
                }} /></label>)}
              <label className="vs-field">{t("Frame rate")}<input type="number" required min={1} max={120} step="any" value={dimensions.fps}
                onChange={e => setDimensions(value => ({ ...value, fps: Number(e.target.value) }))} /></label>
              <label className="vs-field">{t("Background")}<input type="color" value={dimensions.background}
                onChange={e => setDimensions(value => ({ ...value, background: e.target.value }))} /></label>
            </div>
          </>}
          <div className="vs-row"><button className="vs-primary" disabled={!host || busy}>{t(copyFrom ? "Save a copy" : "Create project")}</button>
            <button type="button" disabled={busy} onClick={() => { setNewProject(false); setCopyFrom(null); }}>{t("Cancel")}</button></div>
        </form>}
        <div className="vs-home-list-tools">
          <label className="vs-search"><Search size={15} /><input aria-label={t("Search projects")} placeholder={t("Search projects")}
            value={query} onChange={e => setQuery(e.target.value)} /></label>
          <select aria-label={t("Sort projects")} value={sort} onChange={e => setSort(e.target.value)}>
            <option value="recent">{t("Recent")}</option><option value="modified">{t("Last modified")}</option><option value="name">{t("Name")}</option>
          </select>
          <button disabled={busy} onClick={() => void run(async () => { await refresh(); })}>{t("Refresh")}</button>
          {busy && <span role="status">{t("Loading…")}</span>}
        </div>
        <div className="vs-home-card-grid">{cards.map(summary => {
          const group = groupsById.get(summary.id);
          return <article className="vs-home-card" key={summary.id}>
            <button disabled={busy} onClick={() => {
              const id = group ? [...group.members].sort((a,b) => (recent[b] ?? 0) - (recent[a] ?? 0))[0] ?? summary.id : summary.id;
              void run(() => open(id));
            }}>
              <ProjectPreview summary={summary} host={provider(summary)} />
              <b>{group?.title ?? summary.name}</b>
              <small>{t(summary.binding.kind === "local" ? "Local paths" : summary.binding.kind === "s3" ? "Own S3" : "Prompthon")}
                {group ? ` · ${group.members.length} ${t("Sequences")}` : ` · r${summary.revision}`} · {new Date(summary.updatedAt).toLocaleDateString()}</small>
            </button>
            <button onClick={() => { setCopyFrom(summary); setName(`${summary.name} ${t("Copy")}`); setNewProject(true); }}>{t("Save a copy")}</button>
          </article>;
        })}</div>
        {info && !cards.length && <p className="vs-muted">{t(query ? "No matching projects." : "No projects yet. Create one or import a portable project.")}</p>}
        <LegacyDrafts host={host} binding={binding()} run={run} onImported={finish} />
      </>}
  </div>;
}

function ProjectPreview({ summary, host }: { summary: ProjectSummary; host: StudioHost }) {
  const [asset, setAsset] = useState<AssetRef>();
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      observer.disconnect();
      void host.projects.get(summary.id).then(snapshot => {
        const first = segments(snapshot.document.graph).find(c => c.layerData.visible && c.data.asset &&
          /^(image|video)\//.test(c.data.asset.mimeType));
        if (live) setAsset(first?.data.asset);
      }).catch(() => {});
    });
    if (container.current) observer.observe(container.current);
    return () => { live = false; observer.disconnect(); };
  }, [summary.id, summary.revision]);
  const fallback = <Film size={23} aria-hidden="true" />;
  return <div ref={container} className="vs-project-preview">
    {asset ? <AssetPreview asset={asset} scope={host.scope} resolve={async () => (await host.assets.access(summary.id, asset)).url} fallback={fallback} /> : fallback}
  </div>;
}
