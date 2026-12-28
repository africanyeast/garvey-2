import { StoreError, filedUnder, tagsOf, withTag, type Link, type Thing } from "@/lib/store";
import { vault } from "./store";
import { parseBody, serializeBody } from "./blocks";
import { toNote } from "./shapes";
import { NOTE_RELS, checkNoteLinks, restoreNote } from "./notes";
import type { Attachment, Note } from "@/app/lib/writing-os/types";

// Merging notes (artifacts/MERGE_SPEC.md): the writer picks notes, in the
// order they should read, and they become one new note. Nothing is
// rewritten: its body is each note's blocks one after another. The notes
// merged go to Trash, linked `merged-into` the new note, which lists them
// as `merged_from`. Unmerge brings them back and deletes the merged note.

const MAX_NOTES = 200;

const tagLinks = (t: Thing) => t.header.links.filter((l) => NOTE_RELS.has(l.rel));
const attachmentsOf = (t: Thing) => (Array.isArray(t.header.attachments) ? (t.header.attachments as Attachment[]) : []);

/** Every note's tags, in the order picked: the filing of the first note
 * that has one, then each note's tags added as `withTag` adds a tag (so a
 * section of the document it's filed under files it there, as tagging by
 * hand would). */
export function unionLinks(things: Thing[]): Link[] {
  const fu = things.map((t) => filedUnder(t.header.links)).find(Boolean);
  let links: Link[] = fu ? [fu] : [];
  for (const t of things) {
    for (const tag of tagsOf(tagLinks(t))) {
      links = withTag(links, { kind: tag.kind, id: tag.id, label: tag.label, ...(tag.kind !== "project" ? { projectId: tag.projectId } : {}) });
    }
  }
  return links;
}

/** The ids a merged note was made from, in order; [] for any other note. */
export function mergedFrom(t: Thing): string[] {
  const raw = t.header.merged_from;
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
}

/**
 * Merges 2–200 live notes, in the order given, into a new note and moves
 * them to Trash. Returns the new note and the ids merged.
 */
export async function mergeNotes(input: { notes: string[] }): Promise<{ note: Note; merged: string[] }> {
  const ids = [...new Set(input.notes)];
  if (ids.length < 2 || ids.length > MAX_NOTES) throw new StoreError(`merge 2 to ${MAX_NOTES} notes`);
  const store = await vault();
  const things: Thing[] = [];
  for (const id of ids) {
    const t = await store.get(id);
    if (!t || t.header.kind !== "note" || t.header.trashed_at !== null) throw new StoreError(`no live note ${id}`);
    things.push(t);
  }

  const links = await checkNoteLinks(store, unionLinks(things));
  const attachments: Attachment[] = [];
  for (const t of things) for (const a of attachmentsOf(t)) if (!attachments.some((x) => x.url === a.url)) attachments.push(a);
  const body = things.flatMap((t) => parseBody(t.body));

  const created = await store.create({
    kind: "note",
    body: serializeBody(body),
    links,
    fields: {
      resolved: false,
      ...(things.some((t) => t.header.pinned === true) ? { pinned: true } : {}),
      ...(attachments.length ? { attachments } : {}),
      merged_from: ids,
    },
  });

  for (const id of ids) {
    await store.update(id, (x) => {
      x.header.links = [...x.header.links.filter((l) => l.rel !== "merged-into"), { rel: "merged-into", to: { id: created.header.id } }];
      return x;
    }, { touch: false });
    await store.trash(id);
  }
  return { note: toNote(created), merged: ids };
}

/**
 * Undoes a merge: each note it was made from comes back from Trash as it
 * was (as restoring it by hand would), and the merged note is deleted.
 * Null when `id` isn't a live merged note.
 */
export async function unmergeNote(id: string): Promise<{ restored: Note[] } | null> {
  const store = await vault();
  const current = await store.get(id);
  if (!current || current.header.kind !== "note" || current.header.trashed_at !== null) return null;
  const from = mergedFrom(current);
  if (!from.length) return null;

  const restored: Note[] = [];
  for (const sourceId of from) {
    const t = await store.get(sourceId);
    if (!t || t.header.kind !== "note") continue;
    await store.update(sourceId, (x) => {
      x.header.links = x.header.links.filter((l) => !(l.rel === "merged-into" && l.to.id === id));
      return x;
    }, { touch: false });
    if (t.header.trashed_at !== null && t.header.trashed_with === null) {
      const back = await restoreNote(sourceId);
      if (back && (back as { kind?: string }).kind !== "research") restored.push(back as Note);
    } else if (t.header.trashed_at === null) {
      // Restored by hand from Trash since: already back.
      const live = await store.get(sourceId);
      if (live) restored.push(toNote(live));
    }
  }
  await store.delete(id);
  return { restored };
}
