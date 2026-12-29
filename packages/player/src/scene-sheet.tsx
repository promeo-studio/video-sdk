"use client";
import React, { useLayoutEffect, useRef } from "react";
import {
  blockAsset, captureField, resolvePolicy, type CapturePolicy,
  captureKey,
  type AssetResolver,
  type Json,
  type SceneSheet,
  type SheetBlock,
} from "@prompthon/promeo-contracts";
import { masteryGrade, requiresCorrectCapture, type SceneProgress } from "./scene-progress.js";
import { AnswerReview,optionText } from "./capture-session.js";
import { PlayerIcon } from "./player-icons.js";

export interface SheetBlockProps {
  block: SheetBlock;
  locale: string;
  value?: Json;
  onCapture: (value: Json) => void;
  resolveAsset: AssetResolver;
}

function label(value: Json | undefined, locale: string): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const candidate = value[locale] ?? value[locale.split("-")[0]] ?? value.default ?? value.en;
    if (typeof candidate === "string") return candidate;
  }
  return "";
}

/** Use the same visible name in the Sheet and its directory reminders. */
export function blockTitle(block: SheetBlock, locale: string): string {
  const { preset } = block;
  if (block.prototypeId === "promeo")
    return label(preset.caption, locale) || label(preset.title, locale) || blockAsset(block)!.name;
  return label(preset.label, locale) || label(preset.question, locale) || label(preset.title, locale);
}

function TextContent({ text }: { text: string }) {
  return (
    <>
      {text.split(/\r?\n/).map((line, i) => {
        const content = line
          .replace(/^#{1,4} /, "")
          .split(/(\*\*.+?\*\*)/g)
          .map((part, j) => (j % 2 ? <strong key={j}>{part.slice(2, -2)}</strong> : part));
        if (/^#{1,4} /.test(line)) return <h3 key={i}>{content}</h3>;
        return <p key={i}>{line.startsWith("- ") ? "• " + line.slice(2) : content}</p>;
      })}
    </>
  );
}

// Portable renderers consume Kandas presets as data. No HTML, executable
// components or network endpoints are installed from an untrusted archive.
function PortableBlock({ block, locale, value, onCapture, resolveAsset }: SheetBlockProps) {
  const { preset: p, prototypeId: kind } = block;
  const zh = /^zh/i.test(locale);
  const text = (v?: Json) => label(v, locale);
  const title = blockTitle(block, locale);
  const asset = blockAsset(block);
  if (block.schemaVersion === 1) {
    if (kind === "title") return <h2>{title}</h2>;
    if (kind === "rich_text" || kind === "callout" || kind === "quote")
      return (
        <div className={"pr-" + kind}>
          <TextContent text={text(p.markdown) || text(p.text) || text(p.html).replace(/<[^>]*>/g, "")} />
        </div>
      );
    if (kind === "image" && asset)
      return (
        <figure>
          <img src={resolveAsset(asset)} alt={text(p.alt)} />
          {p.caption && <figcaption>{text(p.caption)}</figcaption>}
        </figure>
      );
    if (kind === "audio" && asset) return <audio controls preload="none" src={resolveAsset(asset)} />;
    if (kind === "free_text_input" || kind === "long_text_input") {
      const props = {
        value: text(value),
        placeholder: text(p.placeholder),
        required: p.required === true,
        onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
          onCapture(event.target.value),
      };
      return (
        <label className="pr-field">
          <b>
            {title}
            {props.required ? " *" : ""}
          </b>
          {p.description && <small>{text(p.description)}</small>}
          {kind === "free_text_input" ? <input {...props} /> : <textarea rows={4} {...props} />}
        </label>
      );
    }
    if (
      [
        "quiz_choice",
        "quiz_single_choice",
        "quiz_multi_choice",
        "survey_single_choice",
        "survey_multi_choice",
        "survey_dropdown",
        "survey_yes_no",
      ].includes(kind)
    ) {
      const field=captureField(block);
      if(field && kind==="survey_dropdown") {
        return <label className="pr-field"><b>{title}{p.required?" *":""}</b>
          <select value={text(value)} onChange={e=>onCapture(e.target.value)}>
            <option value="">{zh?"请选择":"Choose"}</option>
            {field.optionOrder.map(key=><option key={key} value={key}>{optionText(field.optionsById[key],locale)}</option>)}
          </select>
        </label>;
      }
      const options = field ? field.optionOrder.map(key=>field.optionsById[key]) :
        kind === "survey_yes_no"
          ? zh
            ? ["是", "否"]
            : ["Yes", "No"]
          : Array.isArray(p.options)
            ? p.options
            : [];
      const multiple = kind.endsWith("multi_choice");
      const chosen = Array.isArray(value) ? value : [];
      return (
        <fieldset>
          <legend>
            {title}
            {p.required ? " *" : ""}
          </legend>
          {multiple && requiresCorrectCapture(block) && <small>{zh?"请选择所有正确选项":"Select all that apply."}</small>}
          {block.metadata?.lessonMode==="Local choice" && kind.startsWith("survey_") && !field?.answerKey &&
            <small>{zh?"没有错误选项。请选择任一选项，或直接继续。":"There is no wrong choice. Choose any option or continue without answering."}</small>}
          {options.map((option, i) => {
            const key=field?.optionOrder[i] ?? i;
            return <label key={key}>
              <input
                type={multiple ? "checkbox" : "radio"}
                checked={multiple ? chosen.includes(key) : value === key}
                onChange={() =>
                  onCapture(
                    multiple ? (chosen.includes(key) ? chosen.filter((x) => x !== key) : [...chosen, key]) : key,
                  )
                }
              />
              {requiresCorrectCapture(block) && <b>{String.fromCharCode(65+i)}.</b>}
              {text(option)}
            </label>;
          })}
        </fieldset>
      );
    }
  }
  return (
    <div role="alert">
      {zh ? "缺少组件" : "Missing prototype"} · {kind} v{block.schemaVersion}
    </div>
  );
}

export function SheetPanel({
  sheet,
  progress,
  locale,
  resolveAsset,
  change,
  openProject,
  renderBlock, defaults, reviewing, repeat,
}: {
  defaults?:CapturePolicy;
  reviewing?:boolean;
  repeat?:()=>void;
  sheet: SceneSheet;
  progress: SceneProgress;
  locale: string;
  resolveAsset: AssetResolver;
  change: () => void;
  openProject: (block: SheetBlock) => void;
  renderBlock?: (props: SheetBlockProps) => React.ReactNode;
}) {
  const container = useRef<HTMLElement>(null);
  const zh = /^zh/i.test(locale);
  useLayoutEffect(() => {
    container.current!.scrollTop = progress.scrollTop;
  }, [progress]);
  return (
    <article
      ref={container}
      tabIndex={0}
      data-kandas-sheet-id={sheet.sheetId}
      onScroll={(e) => {
        progress.scrollTop = e.currentTarget.scrollTop;
      }}
      className="pr-sheet"
    >
      <div>
        {sheet.title && <h2>{label(sheet.title.translations ?? {}, locale) || sheet.title.default}</h2>}
        {sheet.blocks.map((block) => {
          const id = block.blockId;
          const field=captureField(block);
          const policy=defaults && field ? resolvePolicy(defaults,field) : null;
          const reviewingAnswer=progress.revealed.has(id) && !progress.resubmit.has(id);
          const recorded=policy && policy.capture!=="Local" && progress.committed.has(id) && !progress.resubmit.has(id);
          const frozen=!!policy && (recorded || reviewingAnswer || reviewing);
          const currentValue=progress.answers.get(id);
          const grade=progress.masteryChecked.has(id) ? masteryGrade(block,currentValue) : null;
          const feedback=block.metadata?.localFeedback;
          const selectedKeys=typeof currentValue==="string"?[currentValue]:Array.isArray(currentValue)?currentValue.filter((x):x is string=>typeof x==="string"):[];
          const explanations=feedback && typeof feedback==="object" && !Array.isArray(feedback)
            ? selectedKeys.map(key=>({key,text:label(feedback[key],locale)})).filter(entry=>entry.text)
            : [];
          const props: SheetBlockProps = {
            block,
            locale,
            resolveAsset,
            value: progress.answers.get(id),
            onCapture: (value) => {
              if (frozen || !captureKey(block)) return;
              progress.answers.set(id, value);
              progress.masteryChecked.delete(id);
              progress.revision++;
              progress.passed = false;
              change();
            },
          };
          return (
            <section key={id} data-kandas-block-id={id} tabIndex={-1}>
              {block.prototypeId === "promeo" ? (
                <button className="pr-child" onClick={() => openProject(block)}>
                  <PlayerIcon name={progress.completed.has(id) ? "check" : "play"} />
                  <span>
                    {blockTitle(block, locale)}
                    <small>
                      {progress.completed.has(id)
                        ? zh
                          ? "已完成"
                          : "Completed"
                        : zh
                          ? "打开子工程"
                          : "Open project"}
                    </small>
                  </span>
                  <PlayerIcon name="right" />
                </button>
              ) : (
                <div inert={frozen}>{renderBlock?.(props) ?? <PortableBlock {...props} />}</div>
              )}
              {block.metadata?.lessonMode==="Local choice" && grade===null && explanations.length>0 &&
                <div role="status" className="pr-mastery-feedback reflection">
                  {explanations.map(entry=><p key={entry.key}>{entry.text}</p>)}
                </div>}
              {grade!==null && <div role="status" aria-live="polite" className={"pr-mastery-feedback "+(grade?"correct":"incorrect")}>
                <strong>{grade?(zh?"正确":"Correct"):(zh?"错误 · 请重试":"Incorrect · Try again")}</strong>
                {explanations.map(entry=><p key={entry.key}>{block.prototypeId.endsWith("multi_choice") && field ? String.fromCharCode(65 + field.optionOrder.indexOf(entry.key))+". " : ""}{entry.text}</p>)}
              </div>}
              {reviewingAnswer && progress.reviews.has(id) &&
                <AnswerReview {...progress.reviews.get(id)!}/>}
              {recorded && !reviewingAnswer && <small>{zh?"已作答":"Answered"}</small>}
              {frozen && !reviewing && (policy.capture==="Local" || policy.resubmission==="Multiple") &&
                <button type="button" className="pr-repeat" onClick={()=>{
                  progress.resubmit.add(id);
                  progress.answers.delete(id);
                  progress.masteryChecked.delete(id);
                  progress.revision++;
                  repeat?.();
                }}>{policy.capture==="Local" ? (zh?"再练一次":"Practice again") : (zh?"再次作答":"Answer again")}</button>}
            </section>
          );
        })}
      </div>
    </article>
  );
}
