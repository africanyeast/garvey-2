import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { monotonicFactory } from "ulid";
import { isUlid } from "@/lib/store/id";
import type { DraftPartialBlock } from "@/app/lib/writing-os/schema";
import { VAULT_DIR } from "./paths";

// A writing's version history: snapshots of its draft, kept beside the
// things in `vault/versions/<projectId>/<versionId>.json` (so a vault
// backup carries them). Written on every draft save, coalesced: saves
// within VERSION_WINDOW of a version's start update that version, so one
// stretch of writing is one version, and a long session is one version
// every VERSION_WINDOW. A version is "sealed" — never updated again — when
// it is restored from or something is restored over it.

export const VERSION_WINDOW_MS = 10 * 60 * 1000;

export interface VersionFile {
  id: string;
  /** When the version began (its first save). */
  started: string;
  /** Its last save: the moment the blocks are from. */
  at: string;
  sealed?: boolean;
  /** "restored": a restore wrote it. "original": the draft as it was
   * before history began. */
  origin?: "restored" | "original";
  blocks: DraftPartialBlock[];
}

export type VersionMeta = Omit<VersionFile, "blocks"> & { chars: number; words: number };

/** Version ids sort in the order they were made, even within a millisecond. */
const newId = monotonicFactory();

const dirFor = (projectId: string) => path.join(VAULT_DIR, "versions", projectId);
const fileFor = (projectId: string, id: string) => path.join(dirFor(projectId), `${id}.json`);

/** Saves for one writing run one at a time, so a version is never written
 * twice at once. */
const g = globalThis as { __writingOsVersionLocks?: Map<string, Promise<unknown>> };
function serially<T>(projectId: string, fn: () => Promise<T>): Promise<T> {
  g.__writingOsVersionLocks ??= new Map();
  const locks = g.__writingOsVersionLocks;
  const next = (locks.get(projectId) ?? Promise.resolve()).catch(() => {}).then(fn);
  locks.set(projectId, next);
  return next;
}

async function ids(projectId: string): Promise<string[]> {
  try {
    return (await readdir(dirFor(projectId)))
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.slice(0, -5))
      .filter(isUlid)
      .sort();
  } catch {
    return [];
  }
}

async function read(projectId: string, id: string): Promise<VersionFile | null> {
  try {
    return JSON.parse(await readFile(fileFor(projectId, id), "utf-8")) as VersionFile;
  } catch {
    return null;
  }
}

async function write(projectId: string, v: VersionFile): Promise<void> {
  await mkdir(dirFor(projectId), { recursive: true });
  const file = fileFor(projectId, v.id);
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(v));
  await rename(tmp, file);
}

const same = (a: DraftPartialBlock[], b: DraftPartialBlock[]) => JSON.stringify(a) === JSON.stringify(b);

/** Whether a draft has any text worth a version. */
function blank(blocks: DraftPartialBlock[]): boolean {
  return blocks.every((b) => {
    const x = b as { content?: unknown; children?: unknown[]; type?: string };
    const noContent = x.content === undefined || (Array.isArray(x.content) && x.content.length === 0) || x.content === "";
    return x.type === "paragraph" && noContent && !(x.children ?? []).length;
  });
}

/**
 * Records a save of `blocks`. `previous` is the draft as it was before this
 * save: when a writing has no history yet, it becomes the first version, so
 * history starts from what was there.
 */
export function recordVersion(
  projectId: string,
  blocks: DraftPartialBlock[],
  opts: { previous?: DraftPartialBlock[]; origin?: VersionFile["origin"]; now?: Date } = {}
): Promise<void> {
  return serially(projectId, async () => {
    const now = (opts.now ?? new Date()).toISOString();
    const all = await ids(projectId);
    let latest = all.length ? await read(projectId, all[all.length - 1]) : null;
    if (!latest && opts.previous && !blank(opts.previous) && !same(opts.previous, blocks)) {
      latest = { id: newId(), started: now, at: now, sealed: true, origin: "original", blocks: opts.previous };
      await write(projectId, latest);
    }
    if (latest && same(latest.blocks, blocks)) return;
    if (!latest && blank(blocks)) return;
    const fresh = !latest || latest.sealed || opts.origin || Date.parse(now) - Date.parse(latest.started) >= VERSION_WINDOW_MS;
    if (fresh) {
      await write(projectId, { id: newId(), started: now, at: now, ...(opts.origin ? { origin: opts.origin } : {}), blocks });
    } else {
      await write(projectId, { ...latest!, at: now, blocks });
    }
  });
}

function textOf(blocks: DraftPartialBlock[]): string {
  const out: string[] = [];
  const walk = (b: unknown) => {
    const x = b as { content?: unknown; children?: unknown[]; props?: { title?: string } };
    const inline = (c: unknown): string =>
      typeof c === "string" ? c : Array.isArray(c) ? c.map((n) => (n?.text ?? "") + inline(n?.content)).join("") : "";
    out.push(inline(x.content));
    (x.children ?? []).forEach(walk);
  };
  blocks.forEach(walk);
  return out.join(" ");
}

/** A writing's versions, newest first, without their blocks. */
export async function listVersions(projectId: string): Promise<VersionMeta[]> {
  const all = await ids(projectId);
  const out: VersionMeta[] = [];
  for (const id of all.reverse()) {
    const v = await read(projectId, id);
    if (!v) continue;
    const { blocks, ...meta } = v;
    const text = textOf(blocks).trim();
    out.push({ ...meta, chars: text.length, words: text ? text.split(/\s+/).length : 0 });
  }
  return out;
}

export async function getVersion(projectId: string, id: string): Promise<VersionFile | null> {
  return isUlid(id) ? read(projectId, id) : null;
}

/** Seals the writing's latest version, so the next save starts a new one:
 * what was there before a restore stays as it was. */
export function sealLatest(projectId: string): Promise<void> {
  return serially(projectId, async () => {
    const all = await ids(projectId);
    const latest = all.length ? await read(projectId, all[all.length - 1]) : null;
    if (latest && !latest.sealed) await write(projectId, { ...latest, sealed: true });
  });
}
