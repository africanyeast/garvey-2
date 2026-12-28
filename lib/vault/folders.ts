import { readFile, writeFile } from "node:fs/promises";
import { parse, stringify } from "yaml";
import { newId } from "@/lib/store";
import { ensureVault } from "./bootstrap";
import { FOLDERS_PATH } from "./paths";
import { unfileProjects } from "./project";
import type { Folder } from "@/app/lib/writing-os/types";

// Folders of writings. One small file, since a folder has nothing but a
// name and the folder it's in; which writings are in it is each writing's
// own `folder` field (lib/vault/project.ts).

async function read(): Promise<Folder[]> {
  await ensureVault();
  try {
    const parsed = parse(await readFile(FOLDERS_PATH, "utf-8")) as { folders?: unknown } | null;
    const list = Array.isArray(parsed?.folders) ? parsed.folders : [];
    return list.filter(
      (f): f is Folder => !!f && typeof f === "object" && typeof f.id === "string" && typeof f.title === "string"
    );
  } catch {
    return [];
  }
}

// Writes go one after another, so two quick changes can't interleave.
let queue: Promise<unknown> = Promise.resolve();
function change<T>(fn: (folders: Folder[]) => Promise<{ folders: Folder[]; result: T }>): Promise<T> {
  const run = queue.then(async () => {
    const { folders, result } = await fn(await read());
    await writeFile(FOLDERS_PATH, stringify({ folders }), "utf-8");
    return result;
  });
  queue = run.catch(() => {});
  return run;
}

export function listFolders(): Promise<Folder[]> {
  return read();
}

/** A new folder, inside `parent` if that is one. */
export function createFolder(title: string, parent?: string): Promise<Folder> {
  return change(async (folders) => {
    const inside = parent && folders.some((f) => f.id === parent) ? { parent } : {};
    const folder: Folder = { id: newId(), title: title.trim() || "Untitled folder", ...inside };
    return { folders: [folder, ...folders], result: folder };
  });
}

export function renameFolder(id: string, title: string): Promise<Folder | null> {
  return change(async (folders) => {
    const f = folders.find((x) => x.id === id);
    if (f && title.trim()) f.title = title.trim();
    return { folders, result: f ?? null };
  });
}

/** The folder goes; what was in it moves up to the folder it was in. */
export async function deleteFolder(id: string): Promise<boolean> {
  const gone = await change(async (folders) => {
    const gone = folders.find((f) => f.id === id) ?? null;
    const rest = folders.filter((f) => f.id !== id);
    if (!gone) return { folders: rest, result: null };
    const { parent } = gone;
    return {
      folders: rest.map((f) => (f.parent === id ? { id: f.id, title: f.title, ...(parent ? { parent } : {}) } : f)),
      result: gone,
    };
  });
  await unfileProjects(id, gone?.parent ?? null);
  return !!gone;
}
