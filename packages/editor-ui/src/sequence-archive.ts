import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { projectData, type VideoDocument } from "@prompthon/promeo-contracts";
import { readVideoArchive, VIDEO_ARCHIVE_LIMIT } from "@prompthon/promeo-renderer/archive";
import type { StudioHost } from "@prompthon/promeo-studio-core";
import { projectArchive } from "./archive.js";
import { HostTransport } from "./host.js";

const type = "prompthon.video.sequence-group";
const hash = async (data: Uint8Array<ArrayBuffer>) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), n => n.toString(16).padStart(2, "0")).join("");

export async function createSequenceArchive(title: string, members: { doc: VideoDocument; host: StudioHost }[]) {
  if (!members.length || members.length > 64) throw new Error("Choose between 1 and 64 sequences.");
  const files: Record<string, Uint8Array> = {};
  const references = [];
  let size = 0;
  for (const [index, member] of members.entries()) {
    const zip = await projectArchive(member.doc, new HostTransport(member.host, member.doc.projectId));
    size += zip.size;
    if (size > VIDEO_ARCHIVE_LIMIT - 65536) throw new Error("This collection exceeds 600 MiB. Export the sequences separately.");
    const path = `sequence-${index + 1}.prompthon.zip`;
    const data = new Uint8Array(await zip.arrayBuffer());
    files[path] = data;
    references.push({ path, name: projectData(member.doc.graph).name, sha256: await hash(data) });
  }
  files["sequences.json"] = strToU8(JSON.stringify({ type, version: 1, title, members: references }));
  return new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: "application/zip" });
}

export async function readSequenceArchive(file: File) {
  if (file.size > VIDEO_ARCHIVE_LIMIT) throw new Error("This collection exceeds 600 MiB.");
  const names = new Set<string>();
  let size = 0;
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      size += entry.originalSize;
      if (size > VIDEO_ARCHIVE_LIMIT || names.has(entry.name) ||
          !/^(sequences\.json|sequence-\d{1,2}\.prompthon\.zip)$/.test(entry.name) ||
          (entry.name === "sequences.json" && entry.originalSize > 65536)) throw new Error("Invalid sequence collection.");
      names.add(entry.name);
      return true;
    },
  });
  const manifest = files["sequences.json"] ? JSON.parse(strFromU8(files["sequences.json"])) : null;
  if (manifest?.type !== type || manifest.version !== 1 || typeof manifest.title !== "string" ||
      !manifest.title.trim() || manifest.title.length > 240 || !Array.isArray(manifest.members) ||
      !manifest.members.length || manifest.members.length > 64 || manifest.members.length + 1 !== names.size) throw new Error("Invalid sequence collection.");
  const members: File[] = [];
  for (const member of manifest.members) {
    const path = member?.path;
    if (typeof path !== "string" || !/^sequence-\d{1,2}\.prompthon\.zip$/.test(path) ||
        !names.delete(path) || !files[path] || await hash(new Uint8Array(files[path]!)) !== member.sha256)
      throw new Error("Sequence collection checksum mismatch.");
    const bytes = new Uint8Array(files[path]!);
    await readVideoArchive(bytes);
    members.push(new File([bytes], path, { type: "application/zip" }));
  }
  return { title: manifest.title as string, members };
}
