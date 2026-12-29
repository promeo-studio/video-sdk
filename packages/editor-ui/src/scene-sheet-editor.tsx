import React, { useRef, useState } from "react";
import { readVideoArchive } from "@prompthon/promeo-encoder";
import {
  blockAsset,
  captureField, copyCaptureBlock, enableCapture, projectData, supportsCapture, withCapture,
  type CapturePolicy,
  MAX_PROJECT_LEVELS,
  captureKey,
  clone,
  id,
  requiresLogin,
  scenes,
  setNodeData,
  type AssetRef,
  type CompletionRequirement,
  type JsonObject,
  type SceneData,
  type SheetBlock,
  type VideoDocument,
} from "@prompthon/promeo-contracts";
import { CaptureSettings, PolicySettings } from "./capture-settings.js";
import { useI18n } from "./i18n.js";

export function SceneSheetEditor({
  document,
  sceneId,
  onEdit,
  store,
  preview,
}: {
  document: VideoDocument;
  sceneId: string;
  onEdit: (next: VideoDocument) => boolean;
  store: (file: File) => Promise<AssetRef>;
  preview: () => void;
}) {
  const { locale } = useI18n();
  const zh = locale !== "en";
  const t = (cn: string, en: string) => (zh ? cn : en);
  const defaults = projectData(document.graph).captureDefaults;
  const configure = (overrides: Partial<CapturePolicy> = {}) => {
    try {
      const next = enableCapture(document);
      Object.assign(projectData(next.graph).captureDefaults!,overrides);
      if (!onEdit(next)) throw new Error(t("无法保存采集设置。","Cannot save capture settings."));
      setMessage("");
    } catch (error) {
      setMessage((error as Error).message);
    }
  };
  const scene = scenes(document.graph).find((s) => s.issue.id === sceneId)!;
  const { sheet, completionRequirements = [] } = scene.data;
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef(document);
  latest.current = document;
  const commit = (data: SceneData, upgrade=false) => {
    const next = clone(document);
    const i = next.graph.issues.findIndex((n) => n.id === sceneId);
    next.graph.issues[i] = setNodeData(next.graph.issues[i], data);
    if (data.sheet && next.schemaVersion === 1) next.schemaVersion = 2;
    setMessage(
      onEdit(defaults || upgrade || data.sheet?.blocks.some(b=>supportsCapture(b) && !sheet?.blocks.some(old=>old.blockId===b.blockId)) ? enableCapture(next) : next) ? "" : t("无法保存更改，请检查场景转场和停顿点。", "Check transitions and pause markers."),
    );
  };
  const change = (blocks: SheetBlock[], upgrade=false) =>
    commit({
      ...scene.data,
      sheet: {
        ...sheet,
        sheetId: sheet?.sheetId ?? id(),
        revision: (sheet?.revision ?? 0) + 1,
        blocks,
      },
    },upgrade);
  const add = (prototypeId: string, preset: JsonObject, asset?: AssetRef, upgrade=false) =>
    change([
      ...(sheet?.blocks ?? []),
      {
        blockId: id(),
        prototypeId,
        schemaVersion: 1,
        preset,
        ...(asset ? { metadata: { asset: { ...asset } } } : {}),
      },
    ],upgrade);
  const upload = async (file: File) => {
    setBusy(true);
    setMessage("");
    try {
      let interactive=false;
      const nested = /\.(prv|promeo)$/i.test(file.name);
      if (nested) {
        const archive = await readVideoArchive(file);
        const check = async (child: typeof archive, ancestors: string[]): Promise<void> => {
          if(child.document.schemaVersion===3) interactive=true;
          if (ancestors.includes(child.document.projectId))
            throw new Error(t("工程不能循环嵌套。", "Cannot embed a project within itself."));
          const path = [...ancestors, child.document.projectId];
          const seen = new Set<string>();
          for (const entry of scenes(child.document.graph)) {
            for (const block of entry.data.sheet?.blocks ?? []) {
              if (block.prototypeId !== "promeo") continue;
              if (path.length >= MAX_PROJECT_LEVELS)
                throw new Error(
                  t(
                    "含主工程在内最多三层，请减少嵌套。",
                    "Up to three levels are supported, including the main project.",
                  ),
                );
              const ref = blockAsset(block)!;
              const key = ref.id + "@" + ref.version;
              if (seen.has(key)) continue;
              seen.add(key);
              const asset = child.assets.get(key);
              if (!asset) throw new Error(t("子工程文件缺失。", "Missing nested project."));
              await check(await readVideoArchive(asset.bytes), path);
            }
          }
        };
        await check(archive, [document.projectId]);
      } else if (!/^(audio|image)\//.test(file.type))
        throw new Error(t("请选择工程、图片或音频。", "Choose a project, image or audio file."));
      const asset = await store(file);
      if (latest.current !== document)
        throw new Error(t("工程已更新，请重新选择文件。", "Project changed. Please select the file again."));
      add(nested ? "promeo" : file.type.split("/")[0], { caption: file.name }, asset,interactive);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const rule = (kind: CompletionRequirement, title: string) => (
    <label>
      <input
        type="checkbox"
        checked={completionRequirements.includes(kind)}
        onChange={(e) =>
          commit({
            ...scene.data,
            completionRequirements: e.target.checked
              ? [...completionRequirements, kind]
              : completionRequirements.filter((value) => value !== kind),
          })
        }
      />{" "}
      {title}
    </label>
  );
  const file = useRef<HTMLInputElement>(null);
  const names: Record<string, string> = {
    rich_text: t("正文", "Text"),
    free_text_input: t("短答", "Short answer"),
    long_text_input: t("长答", "Paragraph"),
    survey_single_choice: t("单选题", "Single choice"),
    survey_multi_choice: t("多选题", "Multiple choice"),
    survey_dropdown: t("下拉题", "Dropdown"),
    survey_yes_no: t("是非题", "Yes or no"),
    promeo: t("子工程", "Project"),
    image: t("图片", "Image"),
    audio: t("音频", "Audio"),
  };
  return (
    <div className="vs-scene-sheet">
      <div className="vs-row">
        <strong>{scene.data.name}</strong>
        {sheet && <button onClick={preview}>{t("预览整个工程", "Preview project")}</button>}
      </div>
      <p className="vs-muted">
        {t(
          "有视频内容时显示双栏。只有页面时可全宽阅读。",
          "The Sheet fills the player when this scene has no clips.",
        )}
      </p>
      <fieldset disabled={busy} style={{ border: 0, padding: 0, display: "grid", gap: 14, minWidth: 0 }}>
        <details open={!defaults}>
          <summary>{t("项目答题设置","Project response settings")}</summary>
          {defaults ? <PolicySettings defaults={defaults} zh={zh}
            onChange={patch=>configure(patch as Partial<CapturePolicy>)}/> :
            <button type="button" onClick={()=>configure()}>{t("启用新版答题设置","Enable Capture")}</button>}
        </details>
        {sheet && (
          <>
            <label className="vs-field">
              <span>{t("页面标题", "Page title")}</span>
              <input
                maxLength={4000}
                value={sheet.title?.default ?? ""}
                onChange={(e) => {
                  const updated = { ...sheet, revision: sheet.revision + 1 };
                  if (e.target.value) updated.title = { ...sheet.title, default: e.target.value };
                  else delete updated.title;
                  commit({ ...scene.data, sheet: updated });
                }}
              />
            </label>
            {sheet.blocks.map((block, i) => {
              const kind = block.prototypeId;
              const fieldSettings = captureField(block);
              const replace = (fields: JsonObject) =>
                change(
                  sheet.blocks.map((b) => (b !== block ? b : { ...b, preset: { ...b.preset, ...fields } })),
                );
              const move = (by: number) => {
                const list = [...sheet.blocks];
                list.splice(i, 1);
                list.splice(i + by, 0, block);
                change(list);
              };
              const field =
                kind === "rich_text"
                  ? "markdown"
                  : kind.endsWith("_input")
                    ? "label"
                    : kind.startsWith("survey_") || kind.startsWith("quiz_")
                      ? "question"
                      : blockAsset(block)
                        ? "caption"
                        : null;
              return (
                <div
                  key={block.blockId}
                  style={{ border: "1px solid #80808055", padding: 12, borderRadius: 8 }}
                >
                  <div className="vs-row">
                    <strong>
                      {i + 1} · {names[kind] ?? kind}
                    </strong>
                    <button aria-label={t("上移", "Move up")} disabled={!i} onClick={() => move(-1)}>
                      ↑
                    </button>
                    <button
                      aria-label={t("下移", "Move down")}
                      disabled={i === sheet.blocks.length - 1}
                      onClick={() => move(1)}
                    >
                      ↓
                    </button>
                    <button onClick={() => change(sheet.blocks.filter((b) => b !== block))}>
                      {t("移除", "Remove")}
                    </button>
                  </div>
                  {field && (
                    <textarea
                      aria-label={names[kind] ?? kind}
                      rows={field === "markdown" ? 4 : 2}
                      style={{ width: "100%", marginTop: 8, resize: "vertical" }}
                      value={String(block.preset[field] ?? "")}
                      onChange={(e) => replace({ [field]: e.target.value })}
                    />
                  )}
                  {fieldSettings && defaults && <>
                    <CaptureSettings kind={kind} defaults={defaults} field={fieldSettings} zh={zh}
                      onChange={settings=>change(sheet.blocks.map(b=>b===block?withCapture(b,settings):b))}/>
                    <button type="button" onClick={()=>{
                      const next = [...sheet.blocks];
                      next.splice(i+1,0,copyCaptureBlock(block));
                      change(next);
                    }}>{t("复制题目","Duplicate question")}</button>
                  </>}
                  {captureKey(block) && (
                    <label>
                      <input
                        type="checkbox"
                        checked={block.preset.required !== false}
                        onChange={(e) => replace({ required: e.target.checked })}
                      />{" "}
                      {t("必填", "Required")}
                    </label>
                  )}
                </div>
              );
            })}
          </>
        )}
        <div className="vs-row">
          <button onClick={() => add("rich_text", { format: "markdown", html: "", markdown: "" })}>
            + {names.rich_text}
          </button>
          {["free_text_input", "long_text_input"].map((kind) => (
            <button
              key={kind}
              onClick={() =>
                add(kind, {
                  label: names[kind],
                  required: true,
                  description: "",
                  placeholder: "",
                  defaultValue: "",
                  readOnly: false,
                  validation: {},
                })
              }
            >
              + {names[kind]}
            </button>
          ))}
          <button
            onClick={() =>
              add("survey_yes_no", { question: names.survey_yes_no, description: "", required: true })
            }
          >
            + {names.survey_yes_no}
          </button>
          {["survey_single_choice","survey_multi_choice","survey_dropdown"].map(kind=>
            <button key={kind} onClick={()=>add(kind,{question:names[kind],required:true,
              options:[t("选项 A","Option A"),t("选项 B","Option B")]})}>+ {names[kind]}</button>)}
          <button onClick={() => file.current?.click()}>
            + {t("子工程 / 图片 / 音频", "Project / image / audio")}
          </button>
          <input
            hidden
            type="file"
            ref={file}
            accept=".prv,.promeo,image/*,audio/*"
            onChange={(e) => {
              const selected = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (selected) void upload(selected);
            }}
          />
        </div>
        {sheet && (
          <>
            {!defaults && requiresLogin(scene.data) && (
              <small>
                {t("此页采集回答，观看者须先登录。", "Sign-in required before collecting responses.")}
              </small>
            )}
            <strong>{t("进入下一页的条件", "Requirements to continue")}</strong>
            {rule("all-required-captures", t("完成所有必填项", "Complete required responses"))}
            {rule(
              "all-nested-projects",
              t("完成所有子工程及其场景", "Complete all nested projects and scenes"),
            )}
            {scene.hasVideo && (
              <label className="vs-field">
                <span>{t("默认排列", "Default layout")}</span>
                <select
                  value={
                    (scene.data.layout?.direction ?? "horizontal") +
                    (scene.data.layout?.videoFirst === false ? "-2" : "-1")
                  }
                  onChange={(e) =>
                    commit({
                      ...scene.data,
                      layout: {
                        direction: e.target.value.startsWith("vertical") ? "vertical" : "horizontal",
                        videoFirst: e.target.value.endsWith("1"),
                        videoRatio: scene.data.layout?.videoRatio ?? 0.56,
                      },
                    })
                  }
                >
                  {["horizontal-1", "horizontal-2", "vertical-1", "vertical-2"].map((key, i) => (
                    <option key={key} value={key}>
                      {
                        (zh
                          ? ["视频在左", "视频在右", "视频在上", "视频在下"]
                          : ["Video left", "Video right", "Video above", "Video below"])[i]
                      }
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!sheet.blocks.length && (
              <button
                onClick={() => {
                  const { sheet, layout, completionRequirements, ...rest } = scene.data;
                  commit({ ...rest, durationInFrames: rest.durationInFrames || 1 });
                }}
              >
                {t("移除空页面", "Remove empty Sheet")}
              </button>
            )}
          </>
        )}
      </fieldset>
      {message && <p role="alert">{message}</p>}
    </div>
  );
}
