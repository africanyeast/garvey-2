import { readFile, writeFile } from "node:fs/promises";
import { parse, stringify } from "yaml";
import { newId } from "@/lib/store";
import { ensureVault } from "./bootstrap";
import { FOLDERS_PATH } from "./paths";
import { unfileProjects } from "./project";
import type { Folder } from "@/app/lib/writing-os/types";

// The sidebar's projects: named folders of writings, in sidebar order.
// One small file, since a folder has nothing but a name; which writings
// are in it is each writing's own `folder` field (lib/vault/project.ts).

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

/** A new project, at the top of the list. */
export function createFolder(title: string): Promise<Folder> {
  return change(async (folders) => {
    const folder = { id: newId(), title: title.trim() || "Untitled project" };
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

/** `ids` top to bottom; any left out keep their places after them. */
export function reorderFolders(ids: string[]): Promise<void> {
  return change(async (folders) => {
    const byId = new Map(folders.map((f) => [f.id, f]));
    const moved = ids.map((id) => byId.get(id)).filter((f): f is Folder => !!f);
    const set = new Set(moved.map((f) => f.id));
    return { folders: [...moved, ...folders.filter((f) => !set.has(f.id))], result: undefined };
  });
}

/** The project goes; its writings go back to the Writing list. */
export async function deleteFolder(id: string): Promise<boolean> {
  const found = await change(async (folders) => ({
    folders: folders.filter((f) => f.id !== id),
    result: folders.some((f) => f.id === id),
  }));
  await unfileProjects(id);
  return found;
}
