import { decodeTime } from "ulid";
import { projectDisplayTitle, type Folder, type Project } from "./types";

// What the home page lists: the folders and writings in one folder (or at
// the top), sorted. Pure, so it can be tested without the page.

/** Latest edit first, or A to Z. */
export type Sort = "edited" | "title";

interface Row {
  id: string;
  title: string;
  /** In ms. A folder's is the latest edit inside it, or when it was made. */
  edited: number;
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

function sortRows<T extends Row>(rows: T[], sort: Sort): T[] {
  const byTitle = (a: Row, b: Row) => a.title.localeCompare(b.title, "en", { sensitivity: "base", numeric: true });
  return [...rows].sort((a, b) => (sort === "title" ? 0 : b.edited - a.edited) || byTitle(a, b));
}

const writingRow = (project: Project): WritingRow => ({
  kind: "writing",
  id: project.id,
  title: projectDisplayTitle(project),
  project,
  edited: Date.parse(project.updatedAt),
});

/** Folders first, then writings, each sorted. */
export function directoryRows(projects: Project[], folders: Folder[], at: string | null, sort: Sort): DirectoryRow[] {
  const inside = (id: string) => projects.filter((p) => folderPath(folders, p.folder).some((f) => f.id === id));
  const folderRows = folders
    .filter((f) => parentIn(folders, f.parent) === at)
    .map((folder): FolderRow => {
      const writings = inside(folder.id);
      const edited = writings.length ? Math.max(...writings.map((p) => Date.parse(p.updatedAt))) : decodeTime(folder.id);
      return { kind: "folder", id: folder.id, title: folder.title, folder, count: writings.length, edited };
    });
  const writingRows = projects.filter((p) => parentIn(folders, p.folder) === at).map(writingRow);
  return [...sortRows(folderRows, sort), ...sortRows(writingRows, sort)];
}

/** The last edited, latest first, wherever they are filed. */
export const recentRows = (projects: Project[], count: number): WritingRow[] => sortRows(projects.map(writingRow), "edited").slice(0, count);
