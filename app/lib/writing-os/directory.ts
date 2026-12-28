import { decodeTime } from "ulid";
import { projectDisplayTitle, type Folder, type Project } from "./types";

// What the home page lists: the folders and writings in one folder (or at
// the top), sorted. Pure, so it can be tested without the page.

export type SortKey = "title" | "edited" | "added";
export interface Sort {
  key: SortKey;
  /** The other way round: Z first, or the oldest first. */
  reversed: boolean;
}

interface Row {
  id: string;
  title: string;
  /** Times in ms. A folder's `edited` is the latest edit inside it. */
  edited: number;
  added: number;
}
export type FolderRow = Row & { kind: "folder"; folder: Folder; count: number };
export type WritingRow = Row & { kind: "writing"; project: Project };
export type DirectoryRow = FolderRow | WritingRow;

/** The folder something is in, or null at the top: also for a folder that
 * no longer exists, so nothing can be lost in one. */
const parentIn = (folders: Folder[], id: string | undefined): string | null => (id && folders.some((f) => f.id === id) ? id : null);

/** A folder and everything it sits in, outermost first. */
export function folderPath(folders: Folder[], id: string | null | undefined): Folder[] {
  const path: Folder[] = [];
  let at = folders.find((f) => f.id === id);
  while (at && !path.includes(at)) {
    path.unshift(at);
    const { parent } = at;
    at = folders.find((f) => f.id === parent);
  }
  return path;
}

export const folderHref = (id: string | null) => (id ? `/?folder=${id}` : "/");

export interface Crumb {
  id: string;
  label: string;
  href: string;
}

export const folderCrumbs = (folders: Folder[], id: string | null | undefined): Crumb[] =>
  folderPath(folders, id).map((f) => ({ id: f.id, label: f.title, href: folderHref(f.id) }));

function sortRows<T extends Row>(rows: T[], { key, reversed }: Sort): T[] {
  const byTitle = (a: Row, b: Row) => a.title.localeCompare(b.title, "en", { sensitivity: "base", numeric: true });
  const compare = key === "title" ? byTitle : (a: Row, b: Row) => b[key] - a[key] || byTitle(a, b);
  return [...rows].sort((a, b) => (reversed ? -1 : 1) * compare(a, b));
}

/** Folders first, then writings, each sorted. */
export function directoryRows(projects: Project[], folders: Folder[], at: string | null, sort: Sort): DirectoryRow[] {
  const inside = (id: string) => projects.filter((p) => folderPath(folders, p.folder).some((f) => f.id === id));
  const folderRows = folders
    .filter((f) => parentIn(folders, f.parent) === at)
    .map((folder): FolderRow => {
      const writings = inside(folder.id);
      const added = decodeTime(folder.id);
      const edited = writings.length ? Math.max(...writings.map((p) => Date.parse(p.updatedAt))) : added;
      return { kind: "folder", id: folder.id, title: folder.title, folder, count: writings.length, edited, added };
    });
  const writingRows = projects
    .filter((p) => parentIn(folders, p.folder) === at)
    .map(
      (project): WritingRow => ({
        kind: "writing",
        id: project.id,
        title: projectDisplayTitle(project),
        project,
        edited: Date.parse(project.updatedAt),
        added: Date.parse(project.createdAt),
      })
    );
  return [...sortRows(folderRows, sort), ...sortRows(writingRows, sort)];
}

/** The last edited, latest first, wherever they are filed. */
export const recentWritings = (projects: Project[], count: number): Project[] =>
  [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, count);
