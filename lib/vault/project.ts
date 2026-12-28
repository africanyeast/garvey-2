import { SHARED_FIELDS, newId, type Thing } from "@/lib/store";
import { liveProjectBySlug, projectContents, vault } from "./store";
import { toProject } from "./shapes";
import { slugify } from "./slug";
import { documentEnding } from "@/app/lib/writing-os/blockText";
import { parseBody } from "./blocks";
import type { Project, TrashedProject } from "@/app/lib/writing-os/types";
import { projectDisplayTitle } from "@/app/lib/writing-os/types";

// A project is one thing: its brief is the header, its draft is the body
// (see lib/store). Its notes and comments are separate things linked to
// it. What the writer sees as a "writing" is a project.

/** The header fields a project's brief is stored under. The old
 * separate brief fields (`problem`, `goal`…) are left as they are on disk;
 * once `brief` is written they are no longer read (see `briefFromHeader`). */
function briefFields(p: Omit<Project, "id" | "slug" | "createdAt" | "updatedAt">): Record<string, unknown> {
  return {
    title: p.title,
    subtitle: p.subtitle,
    brief: p.brief,
    ...(p.attachments?.length ? { attachments: p.attachments } : {}),
    status: p.status,
  };
}

function writeProject(t: Thing, p: Project): Thing {
  delete t.header.attachments;
  Object.assign(t.header, briefFields(p), { slug: p.slug, created_at: p.createdAt, updated_at: p.updatedAt });
  return t;
}

/** Uploads in the vault (`/api/uploads/…`) or links, each with a label. */
function validAttachments(v: unknown): v is Project["attachments"] {
  return (
    Array.isArray(v) &&
    v.every(
      (a) =>
        a &&
        typeof a === "object" &&
        ["link", "image", "pdf", "file"].includes(a.kind) &&
        typeof a.label === "string" &&
        typeof a.url === "string" &&
        (a.kind === "link" ? /^https?:\/\//.test(a.url) : a.url.startsWith("/api/uploads/"))
    )
  );
}

/** Top-level app routes a project's URL must not shadow. */
const RESERVED_SLUGS = ["inbox", "style", "trash", "inspector", "api"];

async function liveSlugs(): Promise<Set<string>> {
  const store = await vault();
  return new Set([...RESERVED_SLUGS, ...(await store.list({ kind: "project" })).map((p) => p.header.slug as string)]);
}

/** `base`, or `base-2`, `base-3`… — the first not taken. */
function uniqueSlug(base: string, taken: Set<string>, except?: string): string {
  let slug = base;
  let n = 2;
  while (slug !== except && taken.has(slug)) {
    slug = `${base}-${n}`;
    n += 1;
  }
  return slug;
}

/** Every writing, the last edited first, each with its ending for the home
 * page. */
export async function listProjects(): Promise<Project[]> {
  const store = await vault();
  return (await store.list({ kind: "project" }))
    .map((t) => ({ ...toProject(t), ending: documentEnding(parseBody(t.body)) }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.slug.localeCompare(b.slug));
}

export async function getProject(slug: string): Promise<Project | null> {
  const p = await liveProjectBySlug(await vault(), slug);
  return p ? toProject(p) : null;
}

export async function createProject(input: { title?: string; brief?: string; folder?: string }): Promise<Project> {
  const store = await vault();
  // A brand-new project stays untitled (no fake "Untitled" title stored)
  // until the user actually sets one, or closes the brief without doing so
  // (see `finalizeUntitledProject`). Its slug still needs *something*, so it
  // falls back to `slugify`'s own "untitled" default, uniquified below.
  const title = input.title?.trim() ?? "";
  const slug = uniqueSlug(slugify(title), await liveSlugs());
  const brief = { title, subtitle: "", brief: input.brief ?? "", attachments: [], status: "active" };
  // An empty body reads as today's empty draft (one paragraph).
  const t = await store.create({
    kind: "project",
    body: "",
    fields: { slug, ...briefFields(brief), ...(input.folder ? { folder: input.folder } : {}) },
  });
  return toProject(t);
}

// Trashes the project together with its contents (its notes, its
// research, and the comments on them and on its draft), each
// marked `trashed_with` it so restore brings back exactly that set.
// Nothing is destroyed.
export async function deleteProject(slug: string): Promise<boolean> {
  const store = await vault();
  const p = await liveProjectBySlug(store, slug);
  if (!p) return false;

  const at = new Date().toISOString();
  for (const t of await projectContents(store, p.header.id)) {
    await store.update(
      t.header.id,
      (x) => {
        x.header.trashed_at = at;
        x.header.trashed_with = p.header.id;
        return x;
      },
      { touch: false }
    );
  }
  await store.update(
    p.header.id,
    (x) => {
      x.header.trashed_at = at;
      return x;
    },
    { touch: false }
  );
  return true;
}

/** Brings a trashed project and everything trashed with it back. If its
 * slug has been taken by a new project in the meantime, the restored one is
 * uniquified the same way `createProject` uniquifies a brand-new one. */
export async function restoreProject(id: string): Promise<Project | null> {
  const store = await vault();
  const p = await store.get(id);
  if (!p || p.header.kind !== "project" || p.header.trashed_at === null) return null;
  const slug = uniqueSlug(p.header.slug as string, await liveSlugs());

  for (const t of await projectContents(store, p.header.id, { trashedWith: true })) {
    await store.restore(t.header.id);
  }
  const restored = await store.update(
    p.header.id,
    (x) => {
      x.header.trashed_at = null;
      x.header.trashed_with = null;
      x.header.slug = slug;
      return x;
    },
    { touch: false }
  );
  return restored ? toProject(restored) : null;
}

/** Most recently trashed first. */
export async function listTrashedProjects(): Promise<TrashedProject[]> {
  const store = await vault();
  return (await store.list({ kind: "project", trashed: true }))
    .map((p) => ({
      id: p.header.id,
      title: projectDisplayTitle(toProject(p)),
      trashedAt: p.header.trashed_at as string,
    }))
    .sort((a, b) => b.trashedAt.localeCompare(a.trashedAt));
}

/** Files a writing in a folder, or with null takes it out. Filing isn't
 * editing: its last edit stays as it was. */
export async function fileProject(slug: string, folder: string | null): Promise<boolean> {
  const store = await vault();
  const p = await liveProjectBySlug(store, slug);
  if (!p) return false;
  await store.update(p.header.id, (x) => setFolder(x, folder), { touch: false });
  return true;
}

function setFolder(t: Thing, folder: string | null): Thing {
  if (folder) t.header.folder = folder;
  else delete t.header.folder;
  return t;
}

export async function updateProject(slug: string, patch: Partial<Omit<Project, "slug">>): Promise<Project | null> {
  const store = await vault();
  const p = await liveProjectBySlug(store, slug);
  if (!p) return null;
  const current = toProject(p);
  if (patch.attachments !== undefined && !validAttachments(patch.attachments)) {
    const { attachments: _bad, ...rest } = patch;
    patch = rest;
  }

  // Every rename re-slugs to match the new title — safe because nothing
  // long-lived references a project by slug: tags and links store its id.
  // (Still a no-op unless the title actually changed.)
  let nextSlug = slug;
  const newTitle = patch.title?.trim();
  if (newTitle && newTitle !== current.title.trim()) {
    nextSlug = uniqueSlug(slugify(newTitle), await liveSlugs(), slug);
  }

  // A thing's id never changes, whatever the patch says.
  const next: Project = { ...current, ...patch, id: current.id, slug: nextSlug, updatedAt: new Date().toISOString() };
  await store.update(p.header.id, (x) => writeProject(x, next), { touch: false });
  return next;
}

/** Called when the user closes the brief having never set a title — backs
 * an untitled project into a real "Untitled"/"Untitled N" title (matching
 * the numeric suffix its slug already got at creation, via
 * `projectDisplayTitle`) so a blank title never lingers once they've moved
 * on. A no-op if the project already has a real title. */
export async function finalizeUntitledProject(slug: string): Promise<Project | null> {
  const store = await vault();
  const p = await liveProjectBySlug(store, slug);
  if (!p) return null;
  const current = toProject(p);
  if (current.title.trim()) return current;

  const next: Project = { ...current, title: projectDisplayTitle(current), updatedAt: new Date().toISOString() };
  await store.update(p.header.id, (x) => writeProject(x, next), { touch: false });
  return next;
}

/** Copies a writing's text to a new "<title> Copy", in the same folder.
 * Notes, research and comments stay with the original: a duplicate is a
 * fresh start on the same words. Ids that mention the original in the
 * draft are rewritten, so the copy points only at itself. */
export async function duplicateProject(slug: string): Promise<Project | null> {
  const store = await vault();
  const src = await liveProjectBySlug(store, slug);
  if (!src) return null;
  const source = toProject(src);
  const title = source.title.trim() ? `${source.title.trim()} Copy` : "";
  const newSlug = uniqueSlug(slugify(title), await liveSlugs());
  const id = newId();
  const now = new Date().toISOString();
  const rewrite = (text: string) => text.split(src.header.id).join(id);

  const fields: Record<string, unknown> = { ...src.header };
  for (const k of SHARED_FIELDS) delete fields[k];
  const t = await store.create({
    kind: "project",
    id,
    body: rewrite(src.body),
    created_at: now,
    updated_at: now,
    fields: { ...(JSON.parse(rewrite(JSON.stringify(fields))) as Record<string, unknown>), slug: newSlug, title },
  });
  return toProject(t);
}

/** Bumps a project's `updatedAt` without changing any other field — used
 * when the draft document changes, since that counts as editing the
 * project too. Returns the new timestamp, or null if the project doesn't
 * exist (e.g. it was just trashed). */
export async function touchProject(slug: string): Promise<string | null> {
  const store = await vault();
  const p = await liveProjectBySlug(store, slug);
  if (!p) return null;
  const t = await store.update(p.header.id, (x) => x);
  return t?.header.updated_at ?? null;
}

/** Moves every writing in `folder` to `to` (null: no folder), when the
 * folder is deleted. Trashed ones too, so restoring one never points at a
 * folder that is gone. */
export async function unfileProjects(folder: string, to: string | null): Promise<void> {
  const store = await vault();
  for (const p of await store.list({ kind: "project", trashed: "any" })) {
    if (p.header.folder === folder) await store.update(p.header.id, (x) => setFolder(x, to), { touch: false });
  }
}
