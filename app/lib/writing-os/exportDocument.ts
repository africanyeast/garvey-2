import type { Link } from "@/lib/store/types";
import { blockPlainText } from "./blockText";
import { attachmentMarkdown, blocksMarkdown, formatTime, noteMarkdown, type ExportableNote } from "./exportNotes";
import type { DraftPartialBlock } from "./schema";
import type { Attachment } from "./types";

// Exporting a whole writing as one markdown file, to hand to an LLM: the
// brief, then the draft as clean prose that reads straight through, then
// the notes and open comments about it, each pointing back at the section
// or block it's on by quoting it (block ids mean nothing to a model), then
// the notes about the writing as a whole. Closed notes and comments, alt
// versions and research are left out.

export interface ExportableDocNote extends ExportableNote {
  links: Link[];
}

export interface ExportableComment {
  text: string;
  time: string;
  resolved: boolean;
}

export interface ExportableDocument {
  /** The writing's stable id — what its notes' links point at. */
  id: string;
  title: string;
  subtitle?: string;
  /** What the writing is set as (Tweet, Email…), if anything. */
  agentLabel?: string;
  brief: string;
  attachments?: Attachment[];
  /** The stored document: sections as top-level `section` blocks. */
  document: DraftPartialBlock[];
  /** Every note listed in the writing (filed under or tagged with it). */
  notes: ExportableDocNote[];
  /** Comments by block id. */
  comments: Record<string, ExportableComment[]>;
}

type Children = { children?: DraftPartialBlock[] };
const childrenOf = (b: DraftPartialBlock) => (b as Children).children ?? [];

/** A heading inside the draft, pushed down `by` levels so it sits under
 * the file's own headings. Children are shifted too. */
function shiftHeadings(blocks: DraftPartialBlock[], by: number): DraftPartialBlock[] {
  return blocks.map((b) => {
    const kids = childrenOf(b);
    const props = (b as { props?: { level?: number } }).props;
    const shifted = b.type === "heading" ? { ...b, props: { ...props, level: Math.min(6, (props?.level ?? 2) + by) } } : b;
    return (kids.length ? { ...shifted, children: shiftHeadings(kids, by) } : shifted) as DraftPartialBlock;
  });
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

function quote(s: string, max = 60): string {
  const t = oneLine(s);
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** A place in the draft a note or comment can be about. */
interface Place {
  kind: "section" | "block";
  /** How the export names it: `section "Opening"` or `block "The first…" (in "Opening")`. */
  name: string;
  order: number;
}

function sectionName(b: DraftPartialBlock): string {
  return oneLine(blockPlainText(b)) || "Untitled section";
}

/** Every section and block in document order, by id. */
function placesIn(doc: DraftPartialBlock[]): Map<string, Place> {
  const places = new Map<string, Place>();
  let order = 0;
  const walk = (blocks: DraftPartialBlock[], section: string | null) => {
    for (const b of blocks) {
      if (!b.id) continue;
      if (b.type === "section") {
        const title = sectionName(b);
        places.set(b.id, { kind: "section", name: `section "${title}"`, order: order++ });
        walk(childrenOf(b), title);
        continue;
      }
      const text = quote(blockPlainText(b));
      const label = text ? `block "${text}"` : `a ${b.type ?? "block"} block`;
      places.set(b.id, { kind: "block", name: section ? `${label} (in section "${section}")` : label, order: order++ });
      walk(childrenOf(b), section);
    }
  };
  walk(doc, null);
  return places;
}

/** The draft: each section as a `###` heading over its blocks. */
function draftMarkdown(doc: DraftPartialBlock[]): string {
  const parts = doc.map((b) => {
    if (b.type !== "section") return blocksMarkdown(shiftHeadings([b], 2)).trim();
    const body = blocksMarkdown(shiftHeadings(childrenOf(b), 2)).trim();
    return `### ${sectionName(b)}${body ? `\n\n${body}` : ""}`;
  });
  return parts.filter(Boolean).join("\n\n") || "_(empty)_";
}

/** The places in this writing a note is about, in document order. */
function notePlaces(n: ExportableDocNote, docId: string, places: Map<string, Place>): string[] {
  const ids = n.links
    .filter((l) => (l.rel === "filed-under" || l.rel === "about") && l.to.id === docId && l.to.block && places.has(l.to.block))
    .map((l) => l.to.block as string);
  return [...new Set(ids)].sort((a, b) => places.get(a)!.order - places.get(b)!.order);
}

export function documentToMarkdown(d: ExportableDocument, opts: { now?: Date } = {}): string {
  const now = opts.now ?? new Date();
  const places = placesIn(d.document);
  const notes = d.notes.filter((n) => !n.resolved);

  // Each note goes under the first place it's about (a block before the
  // section it's in, since that's document order); any others are listed
  // on it. Comments go under their block.
  const onPlace = new Map<string, { notes: { n: ExportableDocNote; also: string[] }[]; comments: ExportableComment[] }>();
  const at = (id: string) => onPlace.get(id) ?? onPlace.set(id, { notes: [], comments: [] }).get(id)!;
  const general: ExportableDocNote[] = [];
  for (const n of notes) {
    const ps = notePlaces(n, d.id, places);
    if (!ps.length) general.push(n);
    else at(ps[0]).notes.push({ n, also: ps.slice(1).map((id) => places.get(id)!.name) });
  }
  let commentCount = 0;
  for (const [block, cs] of Object.entries(d.comments)) {
    const open = cs.filter((c) => !c.resolved);
    if (!open.length || !places.has(block)) continue;
    at(block).comments.push(...open);
    commentCount += open.length;
  }

  const sectionCount = [...places.values()].filter((p) => p.kind === "section").length;
  const blockCount = places.size - sectionCount;
  const stats = [
    d.agentLabel ? `Set as: ${d.agentLabel}` : null,
    `${sectionCount} ${sectionCount === 1 ? "section" : "sections"}`,
    `${blockCount} ${blockCount === 1 ? "block" : "blocks"}`,
    `${notes.length} ${notes.length === 1 ? "note" : "notes"}`,
    commentCount ? `${commentCount} ${commentCount === 1 ? "comment" : "comments"}` : null,
  ].filter(Boolean);
  const header = [`# ${d.title}`, d.subtitle?.trim(), `Exported ${formatTime(now.toISOString())} · ${stats.join(" · ")}`].filter(Boolean).join("\n\n");

  const brief = [`## Brief`, "", d.brief.trim() || "_(empty)_"];
  if (d.attachments?.length) brief.push("", "Attachments:", "", ...d.attachments.map(attachmentMarkdown));

  let noteNo = 0;
  const onDraft = [...onPlace.entries()]
    .sort(([a], [b]) => places.get(a)!.order - places.get(b)!.order)
    .map(([id, { notes: ns, comments: cs }]) => {
      const items = [
        ...ns.map(({ n, also }) => noteMarkdown(n, `#### Note ${++noteNo}`, also.length ? [`Also about: ${also.join("; ")}`] : [])),
        ...[...cs].sort((a, b) => a.time.localeCompare(b.time)).map((c) => `#### Comment\n\nDate: ${formatTime(c.time)}\n\n${c.text.trim() || "_(empty)_"}`),
      ];
      return [`### On ${places.get(id)!.name}`, ...items].join("\n\n");
    });
  const generalNotes = general.map((n) => noteMarkdown(n, `### Note ${++noteNo}`));

  const parts = [header, brief.join("\n"), `## Draft\n\n${draftMarkdown(d.document)}`];
  if (onDraft.length) parts.push(`## Notes on the draft\n\n${onDraft.join("\n\n")}`);
  if (generalNotes.length) parts.push(`## General notes\n\n${generalNotes.join("\n\n")}`);
  return parts.join("\n\n---\n\n") + "\n";
}
