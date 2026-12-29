"use client";
import { useI18n } from "./i18n.js";
import { I18nProvider, LocaleSwitcher, type LocaleProps } from "./i18n.js";

import React, { useEffect, useMemo, useState } from "react";
import { Film, Plus, FolderOpen, ArrowUpRight, RefreshCw } from "lucide-react";
import {
  createDocument,
  id,
  type VideoDocument,
} from "@prompthon/promeo-contracts";
import type { RendererRegistry } from "@prompthon/promeo-renderer";
import { VideoEditor } from "./editor.js";
import { CommunityTransport, jsonRequest } from "./transport.js";
import { importArchive, remapTeamAssets } from "./archive.js";
import { applyTemplate } from "./templates.js";
import { scenes } from "@prompthon/promeo-contracts";
import { stored, persist } from "./storage.js";
import { PromeoBrand } from "./brand.js";
export function StudioWorkspace(
  props: Parameters<typeof CommunityWorkspace>[0] & LocaleProps,
) {
  return (
    <I18nProvider {...props}>
      <CommunityWorkspace {...props} />
    </I18nProvider>
  );
}
function CommunityWorkspace({
  base = "",
  teamId: fixedTeam,
  allowLocal = false,
  interactiveStops = false,
  localExportBase = "",
  registry,
}: {
  base?: string;
  teamId?: string;
  allowLocal?: boolean;
  interactiveStops?: boolean;
  localExportBase?: string;
  registry?: RendererRegistry;
}) {
  const { t: tr } = useI18n();

  const [teams, setTeams] = useState<any[]>([]),
    [teamId, setTeamId] = useState(fixedTeam ?? ""),
    [projects, setProjects] = useState<any[]>([]),
    [identity, setIdentity] = useState(""),
    [initial, setInitial] = useState<VideoDocument | null>(null),
    [local, setLocal] = useState(false),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [name, setName] = useState("我的视频工程"),
    [localProjects, setLocalProjects] = useState<
      Array<{ id: string; name: string }>
    >([]);
  const communityHome = allowLocal ? base || "http://localhost:3300" : base;
  const transport = useMemo(
    () =>
      initial && !local && teamId
        ? new CommunityTransport(base, identity, teamId, initial.projectId)
        : undefined,
    [base, identity, teamId, initial?.projectId, local],
  );
  const loadTeams = async () => {
    setLoading(true);
    try {
      const response = await jsonRequest<any>(
        `${base}/api/community/video-teams`,
      );
      setTeams(response.items);
      setIdentity(response.actorId);
      setError("");
      if (!teamId) setTeamId(response.items[0]?.teamId ?? "");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void loadTeams();
    if (allowLocal)
      void stored<Array<{ id: string; name: string }>>(
        "local-project-index",
      ).then((v) => setLocalProjects(v ?? []));
  }, []);
  useEffect(() => {
    if (!teamId) return;
    let active = true;
    jsonRequest<any>(`${base}/api/community/teams/${teamId}/video-projects`)
      .then((r) => {
        if (active) {
          setProjects(r.items);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [base, teamId, initial]);
  const open = async (projectId: string) => {
    try {
      const result = await jsonRequest<any>(
        `${base}/api/community/teams/${teamId}/video-projects/${projectId}`,
      );
      setLocal(false);
      setInitial(result.document);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const create = async (isLocal: boolean, document?: VideoDocument) => {
    try {
      if (isLocal) {
        let doc = document ?? createDocument(name);
        if (!document)
          doc = applyTemplate(doc, scenes(doc.graph)[0]!.issue.id, "showcase");
        const list = [
          ...localProjects,
          { id: doc.projectId, name: doc.graph.issues[0]!.title },
        ];
        await persist("local-project-index", list);
        setLocalProjects(list);
        await persist(`local:${doc.projectId}`, {
          document: doc,
          base: doc,
          pending: null,
        });
        setLocal(true);
        setInitial(doc);
      } else {
        let imported = document;
        if (imported)
          imported = await remapTeamAssets(
            imported,
            new CommunityTransport(base, identity, teamId, "import"),
          );
        const result = await jsonRequest<any>(
          `${base}/api/community/teams/${teamId}/video-projects`,
          {
            requestId: id(),
            name,
            ...(imported ? { document: imported } : {}),
          },
        );
        setLocal(false);
        setInitial(result.document);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  };
  if (initial)
    return (
      <VideoEditor
        interactiveStops={interactiveStops}
        key={`${local ? "local" : identity}:${initial.projectId}`}
        initial={initial}
        transport={transport}
        registry={registry}
        teamName={
          local ? "本地工作区" : teams.find((t) => t.teamId === teamId)?.name
        }
        onHome={() => setInitial(null)}
        localExportBase={localExportBase}
      />
    );
  return (
    <div className="vs-home">
      <div className="vs-home-header">
        <PromeoBrand />
        <LocaleSwitcher />
        <span className="vs-spacer" />
        <a href={`${communityHome}/dashboard`}>{tr("返回 Community ↗")}</a>
      </div>
      <p className="vs-muted">{tr("YOUR TEAM. YOUR STORY.")}</p>
      <h1>{tr("把想法，变成团队的作品。")}</h1>
      <p className="vs-muted">
        {" "}
        {tr("场景、图层与片段。即时播放，共同编辑，按版本发布。")}{" "}
      </p>
      <div className="vs-home-actions">
        <select
          aria-label={tr("当前 Team")}
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
          disabled={!teams.length}
        >
          {!teams.length && (
            <option value={loading ? "读取 Teams…" : "请先登录 Community"}>
              {tr(loading ? "读取 Teams…" : "请先登录 Community")}
            </option>
          )}
          {teams.map((t) => (
            <option key={t.teamId} value={t.teamId}>
              {t.name}
            </option>
          ))}
        </select>
        <input
          aria-label={tr("新工程名称")}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          className="vs-primary"
          disabled={!teamId || !identity}
          onClick={() => void create(false)}
        >
          <Plus size={16} /> {tr("新建 Team 工程")}{" "}
        </button>
        <button title={tr("刷新 Teams")} onClick={() => void loadTeams()}>
          <RefreshCw size={15} />
        </button>
        <a href={`${communityHome}/dashboard`}>{tr("创建或管理 Team ↗")}</a>
      </div>
      {error && (
        <p className="vs-error" role="alert">
          {tr(error)}{" "}
          <a
            href={`${communityHome}/sign-in?redirect_url=${encodeURIComponent("/dashboard")}`}
          >
            {" "}
            {tr("登录 Community")}{" "}
          </a>
        </p>
      )}
      <div className="vs-home-card-grid">
        {projects.map((project) => (
          <button
            className="vs-home-card"
            key={project.id}
            onClick={() => void open(project.id)}
          >
            <Film size={27} />
            <b>{project.name}</b>
            <small>
              {" "}
              {tr("版本")} {project.revision} ·{" "}
              {project.visibility === "team" ? "Team only" : "Public"} ·{" "}
              {project.mode === "live" ? tr("跟随最新") : tr("快照")}
            </small>
          </button>
        ))}
      </div>
      {allowLocal && (
        <>
          <h2>{tr("本地工作区")}</h2>
          <p className="vs-muted">
            {" "}
            {tr(
              "本地草稿保存于当前浏览器。导入 Team 工程后，可使用协作和发布。",
            )}{" "}
          </p>
          <div className="vs-home-actions">
            <button onClick={() => void create(true)}>
              <Plus size={16} /> {tr("新建本地草稿")}{" "}
            </button>
            <label className="vs-file-button">
              {" "}
              {tr("导入本地工程包")}{" "}
              <input
                type="file"
                hidden
                accept=".prv,.promeo,.zip,.json"
                onChange={async (e) => {
                  try {
                    const f = e.target.files?.[0];
                    if (f) await create(true, await importArchive(f));
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              />
            </label>
          </div>
          <div className="vs-home-card-grid">
            {localProjects.map((project) => (
              <button
                className="vs-home-card"
                key={project.id}
                onClick={async () => {
                  const data = await stored<{ document: VideoDocument }>(
                    `local:${project.id}`,
                  );
                  if (data) {
                    setLocal(true);
                    setInitial(data.document);
                  }
                }}
              >
                <FolderOpen size={25} />
                <b>{project.name}</b>
                <small>{tr("本地草稿")}</small>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
