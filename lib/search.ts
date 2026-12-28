import { filedUnder } from "./store/links";
import { listProjects } from "./vault/project";
import { listNotes } from "./vault/notes";
import { listResearch } from "./vault/research";
import { getDraft } from "./vault/draft";
import { projectDisplayTitle } from "@/app/lib/writing-os/types";
import type { AgentId } from "@/lib/plugins/writing-assist/agents";
import type { DraftPartialBlock } from "@/app/lib/writing-os/schema";

export type SearchResultKind = "project" | "note" | "research";
/** Where in the vault the text was found — shown on the result. */
export type SearchResultWhere = "title" | "brief" | "draft" | "note" | "research";

export interface SearchResult {
  kind: SearchResultKind;
  where: SearchResultWhere;
  /** A project's type, for its icon. */
  agent?: AgentId;
  projectSlug: string;
  projectTitle: string;
  /** For a note, its id — the search opens it straight away. */
  noteId?: string;
  /** For a research item, its id — opened the same way. */
  researchId?: string;
  /** For a match in a writing's body, the block it's in — `href` scrolls
   * the writing to it and flashes it. */
  blockId?: string;
  /** Short label for the result row, e.g. the project title. */
  title: string;
  /** A snippet of the matched text, for preview + highlighting. */
  snippet: string;
  href: string;
}

/** Walks a BlockNote block tree, joining every inline text node (including
 * nested list/section children) into one plain-text string — drafts are
 * stored as block JSON, not markdown, so this is the only way to search
 * their contents. */
function blockTreeText(blocks: DraftPartialBlock[]): string {
  const parts: string[] = [];
  const walk = (block: DraftPartialBlock) => {
    const content = (block as { content?: unknown }).content;
    if (Array.isArray(content)) {
      for (const item of content) {
        if (typeof item === "string") parts.push(item);
        else if (item && typeof item === "object" && "text" in item && typeof item.text === "string") {
          parts.push(item.text);
        }
      }
    }
    const children = (block as { children?: DraftPartialBlock[] }).children;
    if (Array.isArray(children)) children.forEach(walk);
  };
  blocks.forEach(walk);
  return parts.join(" ");
}

const BLOCKS_PER_WRITING = 5;

/** The blocks (depth-first, up to `limit`) whose own text contains
 * `qLower`, with that text — so a draft match can go to the very block
 * it's in. */
function findBlocks(blocks: DraftPartialBlock[], qLower: string, limit: number): { id: string; text: string }[] {
  const hits: { id: string; text: string }[] = [];
  const walk = (list: DraftPartialBlock[]) => {
    for (const block of list) {
      if (hits.length >= limit) return;
      const text = blockTreeText([{ ...block, children: [] } as DraftPartialBlock]);
      if (block.id && text.toLowerCase().includes(qLower)) hits.push({ id: block.id, text });
      const children = (block as { children?: DraftPartialBlock[] }).children;
      if (Array.isArray(children)) walk(children);
    }
  };
  walk(blocks);
  return hits;
}

/** A short excerpt of `text` centered on the first match of `query`
 * (case-insensitive), padded with ellipses when truncated. Falls back to the
 * start of the text if there's no match (shouldn't happen given callers only
 * build a snippet after finding a match, but keeps this safe standalone). */
function makeSnippet(text: string, query: string, radius = 60): string {
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return text.slice(0, radius * 2).trim();
  const start = Math.max(0, idx - radius);
  const end = Math.min(text.length, idx + query.length + radius);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}

export async function searchVault(query: string): Promise<SearchResult[]> {
  const q = query.trim();
  if (!q.length) return [];
  const qLower = q.toLowerCase();
  const results: SearchResult[] = [];

  const projects = await listProjects();

  // A writing gives one result per place the text was found, each saying
  // where (`where`) and opening that place: its title opens the writing,
  // its brief opens the brief, and each matching block of its draft (up to
  // a few) scrolls to that block. A match only across two blocks still
  // finds the draft, just not one block of it.
  // Kept per writing and joined in the writings' order, so a writing's
  // results sit together whichever draft loads first.
  const perWriting = await Promise.all(
    projects.map(async (project) => {
      const results: SearchResult[] = [];
      const title = projectDisplayTitle(project);
      const base = { kind: "project" as const, agent: project.agent, projectSlug: project.slug, projectTitle: title, title };

      const heading = [title, project.subtitle].filter(Boolean).join(" — ");
      if (heading.toLowerCase().includes(qLower)) {
        results.push({ ...base, where: "title", snippet: project.subtitle || title, href: `/${project.slug}` });
      }
      if (project.brief?.toLowerCase().includes(qLower)) {
        results.push({ ...base, where: "brief", snippet: makeSnippet(project.brief, q), href: `/${project.slug}?brief=1&find=${encodeURIComponent(q)}` });
      }

      const draft = await getDraft(project.slug);
      const blocks = findBlocks(draft, qLower, BLOCKS_PER_WRITING);
      for (const block of blocks) {
        results.push({
          ...base,
          where: "draft",
          blockId: block.id,
          snippet: makeSnippet(block.text, q),
          href: `/${project.slug}?at=${encodeURIComponent(block.id)}`,
        });
      }
      if (!blocks.length) {
        const draftText = blockTreeText(draft);
        if (draftText.toLowerCase().includes(qLower)) {
          results.push({ ...base, where: "draft", snippet: makeSnippet(draftText, q), href: `/${project.slug}` });
        }
      }
      return results;
    })
  );
  results.push(...perWriting.flat());

  const projectById = new Map(projects.map((p) => [p.id, p]));

  // Notes: one result each, pointing at the project a note is filed under,
  // or at the Inbox (listed after them) for a capture filed nowhere.
  const inbox: SearchResult[] = [];
  for (const note of await listNotes()) {
    const noteText = blockTreeText(note.body);
    if (!noteText.toLowerCase().includes(qLower)) continue;
    const project = projectById.get(filedUnder(note.links)?.to.id ?? "");
    if (project) {
      const projectTitle = projectDisplayTitle(project);
      results.push({
        kind: "note",
        where: "note",
        projectSlug: project.slug,
        projectTitle,
        noteId: note.id,
        title: projectTitle,
        snippet: makeSnippet(noteText, q),
        href: `/${project.slug}`,
      });
    } else {
      inbox.push({
        kind: "note",
        where: "note",
        projectSlug: "",
        projectTitle: "Inbox",
        noteId: note.id,
        title: "Inbox",
        snippet: makeSnippet(noteText, q),
        href: `/inbox`,
      });
    }
  }

  // Research: one result each, placed like a note. Its brief and its
  // findings are both searched; the snippet comes from whichever matched.
  for (const item of await listResearch()) {
    const text = [blockTreeText(item.brief), blockTreeText(item.body)].find((t) => t.toLowerCase().includes(qLower));
    if (!text) continue;
    const project = projectById.get(filedUnder(item.links)?.to.id ?? "");
    const projectTitle = project ? projectDisplayTitle(project) : "Inbox";
    (project ? results : inbox).push({
      kind: "research",
      where: "research",
      projectSlug: project?.slug ?? "",
      projectTitle,
      researchId: item.id,
      title: projectTitle,
      snippet: makeSnippet(text, q),
      href: project ? `/${project.slug}` : "/inbox",
    });
  }

  return [...results, ...inbox];
}
