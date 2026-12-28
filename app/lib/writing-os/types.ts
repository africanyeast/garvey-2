import type { DraftPartialBlock } from "./schema";
import type { Link } from "@/lib/store/types";

export type { Link, Ref } from "@/lib/store/types";

// Sections aren't a separate data structure — a top-level heading block in
// the document *is* a section (see `writing-os/sections.ts`), so a
// `SectionKey` is just that heading block's own (stable) id.
export type SectionKey = string;

// A note and an inbox item are the same idea — freeform captured text,
// optionally tagged, optionally carrying one attachment (a link, image, or
// file/PDF preview). They share this shape and the same row component.
export type AttachmentKind = "link" | "image" | "pdf" | "file";

/** An image's OCR result — a durable property of the attachment, not a
 * one-shot dialog result: it persists on the note so reopening it later
 * still shows the transcript. `instructions` is the standing feedback the
 * user gave last time ("this is handwritten", "ignore the letterhead") —
 * reused on the next retry until the user changes it. */
export interface AttachmentTranscription {
  /** Block JSON, same shape as a note/draft — edited through the same
   * editor surface (see `TranscriptionPanel`), never a plain string. */
  blocks: DraftPartialBlock[];
  instructions?: string;
  updatedAt: string;
}

export interface Attachment {
  kind: AttachmentKind;
  label: string; // domain for a link, filename for an image/pdf/file
  /** Where to fetch it: the external URL for a "link", or `/api/uploads/<name>`
   * for anything uploaded from disk. */
  url: string;
  mimeType?: string;
  transcription?: AttachmentTranscription;
}

export const attachmentMeta: Record<AttachmentKind, string> = {
  link: "Web Link",
  image: "Image",
  pdf: "PDF",
  file: "File",
};

/** A note — anything captured, in a project or in the Inbox (an inbox
 * capture is a note filed under no project). What it's about is its
 * `links`: at most one `filed-under` (its project, optionally a section in
 * it) and any number of `about` links, which are its "@"/"#" tags. See
 * `lib/store/links.ts` for what each tag operation does to them. */
export interface Note {
  id: string;
  /** Block JSON, the same shape as the draft document — never a markdown
   * string; see `lib/vault/blocks.ts`. */
  body: DraftPartialBlock[];
  time: string;
  resolved: boolean;
  /** Pinned notes sit at the top of the Notes panel's lists. */
  pinned?: boolean;
  attachments?: Attachment[];
  links: Link[];
  /** It was made by merging notes (MERGE_SPEC.md); Unmerge puts them back. */
  merged?: boolean;
}

/** Where a research item's run stands (artifacts/RESEARCH_SPEC.md, decision
 * 16): `idle` until it is first run. */
export type ResearchStatus = "idle" | "running" | "done" | "stopped" | "failed";

/** One thing a run found: the claim, the passage that supports it, word
 * for word, and the source it is in (a `source` thing's id). */
export interface ResearchFinding {
  claim: string;
  quote: string;
  source: string;
  /** The follow-up that recorded it (its `ResearchFollowup.id`); unset for
   * a run of the whole brief. Follow-ups run side by side, so this, not
   * the order, says which findings are whose. */
  run?: string;
}

/** What the last run did and cost, kept on the item. */
export interface ResearchRunStats {
  /** Its line in the run log (`lib/ai/runs.ts`). */
  runId?: string;
  turns: number;
  searches: number;
  reads: number;
  /** Every token the run used (in, cached and out), loop and write-up. */
  tokens: number;
  usd: number;
}

/** A run in progress, as the panel polls it. */
export interface ResearchProgress {
  status: ResearchStatus;
  /** What it is doing now: "Searching: …", "Reading: …", "Writing up". */
  activity: string;
  findings: number;
  tokens: number;
  /** The follow-up this run is for; unset for a run of the whole brief. */
  followup?: string;
  /** That follow-up's id (`ResearchFollowup.id`), to tell side-by-side
   * follow-ups apart and stop one of them. */
  key?: string;
}

/** A question asked after a run, to look into on top of the brief
 * (RESEARCH_SPEC.md, Phase 3). Kept on the item, so Run again covers it too. */
export interface ResearchFollowup {
  /** Unset on follow-ups asked before they could run side by side. */
  id?: string;
  ask: string;
  at: string;
  /** How it ended, when it didn't simply finish: shown on its line. */
  outcome?: "stopped" | "failed";
  error?: string;
}

/** What a follow-up last put into the findings: the blocks it inserted,
 * highlighted until the writer keeps them or undoes them. */
export interface ResearchInsertion {
  /** The follow-up's id; its Keep / Undo settles this one alone. */
  id: string;
  ask: string;
  blocks: string[];
}

/** A thread a run left underexplored, offered to the writer to explore as
 * a follow-up or remove (RESEARCH_SPEC.md, decision 23). */
export interface ResearchSuggestion {
  id: string;
  /** The follow-up question it would ask. */
  ask: string;
  /** Why it's worth more depth, in a few words. */
  why?: string;
}

/** A research item (artifacts/RESEARCH_SPEC.md): its own kind of thing,
 * tagged and listed exactly like a note. The `brief` is the writer's, one
 * free text written like a note, whose first line is the item's title; the
 * `body` is the findings, written by a run (or by hand). */
export interface Research {
  id: string;
  kind: "research";
  brief: DraftPartialBlock[];
  body: DraftPartialBlock[];
  time: string;
  resolved: boolean;
  pinned?: boolean;
  links: Link[];
  status: ResearchStatus;
  ranAt?: string;
  /** How many findings runs have recorded. */
  findings?: number;
  /** The last run's numbers. */
  run?: ResearchRunStats;
  /** Why the last run failed. */
  error?: string;
  /** A later run's write-up, waiting to be accepted or discarded. */
  proposal?: DraftPartialBlock[];
  /** Follow-ups asked so far, oldest first. */
  followups?: ResearchFollowup[];
  /** The last follow-up's insertions, until kept or undone. */
  /** One per follow-up whose additions are still marked, oldest first. */
  inserted?: ResearchInsertion[];
  /** Threads the runs suggest exploring further. */
  suggestions?: ResearchSuggestion[];
}

/** A comment on a block in a project's draft — the only thing that takes
 * comments. Its one `comment-on` link is `{ project, block }`. */
export interface Comment {
  id: string;
  links: Link[];
  text: string;
  time: string;
  resolved: boolean;
}

/** A trashed note, or a trashed research item shown the same way (its
 * `body` is then its brief, for the preview). */
export interface TrashedNote extends Note {
  trashedAt: string;
  kind?: "research";
}

/** What the expand shell can show: a block, a note (a
 * project note or an inbox capture), or a research item. A section is a
 * page of its own (`sectionPage.tsx`), not an expanded view. */
export type ExpandedKind = "block" | "note" | "research";

export interface ExpandedItem {
  kind: ExpandedKind;
  key: string | number;
  backTo: ExpandedItem | null;
}

/** A folder of writings, on the home page. Only a grouping: a writing in
 * one is unchanged. Kept in the vault's folders.yaml. */
export interface Folder {
  /** A ULID, so it also says when the folder was made. */
  id: string;
  title: string;
  /** The folder it is inside, if any. */
  parent?: string;
}

export interface Project {
  /** Stable identity, generated once at creation and never changed —
   * everything that needs to keep pointing at "this project" regardless of
   * a rename (every link) stores this, not `slug`. */
  id: string;
  /** The URL/directory name — derived from `title`, and free to change on
   * rename (see `updateProject`). Never stored as a long-lived reference;
   * always resolved fresh from `id` at display/link time. */
  slug: string;
  title: string;
  subtitle: string;
  /** Everything the writer knows about the piece outside the draft — what
   * it is, the problem, who it's for, the argument, the goal — as one
   * freeform text, the way an assistant's memory reads. See `briefFromHeader`. */
  brief: string;
  /** The brief's files and screenshots, kept in the vault like a note's;
   * an image's read text is its `transcription`. */
  attachments: Attachment[];
  status: string;
  /** ISO timestamp of the last edit to this project — brief fields, title/
   * subtitle, or the draft document itself. Drives the "Edited ... ago" in
   * the draft header. */
  updatedAt: string;
  /** ISO timestamp of when the project was first created — never changes
   * after creation. "Added" on the home page. */
  createdAt: string;
  /** The folder it is filed in, by `Folder.id`; none when it's loose. */
  folder?: string;
  /** Its last few lines, on the list of writings only (`listProjects`). */
  ending?: string;
}

/** A brand-new project can be left with no title (Notion-style "Untitled").
 * The slug already gets a numeric suffix on collision (`untitled`,
 * `untitled-2`, ...) — reuse that to number the display label too, since we
 * don't want to store a fake title just to disambiguate blank projects. */
export function projectDisplayTitle(project: Pick<Project, "title" | "slug">): string {
  if (project.title.trim()) return project.title;
  const match = project.slug.match(/^untitled(?:-(\d+))?$/);
  if (!match) return "Untitled";
  return match[1] ? `Untitled ${match[1]}` : "Untitled";
}

/** A project's brief from its stored header. Projects written before the
 * brief was one field kept it as separate writing type / problem / agenda /
 * arguments / goal fields; until the brief is first saved, those are read
 * as one text, so nothing the writer put there is lost. */
export function briefFromHeader(h: Record<string, unknown>): string {
  if (typeof h.brief === "string") return h.brief;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const args = Array.isArray(h.arguments) ? h.arguments.map(str).filter(Boolean) : [];
  return [
    str(h.writing_type) && `Kind of writing: ${str(h.writing_type)}`,
    str(h.problem) && `Problem: ${str(h.problem)}`,
    str(h.agenda) && `Agenda: ${str(h.agenda)}`,
    args.length > 0 && `Arguments:\n${args.map((a) => `- ${a}`).join("\n")}`,
    str(h.goal) && `Goal: ${str(h.goal)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export interface TrashedProject {
  id: string;
  title: string;
  trashedAt: string;
}

export type DocMode = "edit" | "preview";
