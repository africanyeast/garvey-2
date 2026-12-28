import { randomUUID } from "node:crypto";
import type { DraftPartialBlock } from "@/app/lib/writing-os/schema";
import { blockPlainText } from "@/app/lib/writing-os/blockText";
import { sourcesSpan as sharedSourcesSpan } from "@/app/lib/writing-os/researchSources";
import { citedSources, markdownToBlocks, sourceBullet, type CitedFinding } from "./writeup";

// A follow-up's write-up, put into the findings (artifacts/RESEARCH_SPEC.md,
// Phase 3). The placing call sees the findings as an outline, each block
// with a short ref (b1, b2, …), and answers with pieces of markdown, each
// under "@after b7" (or "@after end"). They're inserted after those blocks
// and nothing already there is changed: the writer may have edited the
// findings, and insert-only is what makes Undo exact. New sources join the
// "Sources" list.

type Block = DraftPartialBlock & { id?: string; type?: string; children?: Block[]; content?: unknown };

const MAX_LINE = 280;

const sourcesSpan = (body: Block[]) => sharedSourcesSpan(body);

const TYPE_LABEL: Record<string, string> = {
  heading: "heading",
  paragraph: "para",
  bulletListItem: "bullet",
  numberedListItem: "numbered",
  quote: "quote",
  table: "table",
};

/** The findings as the placing call reads them, one block a line, nested
 * blocks indented, the "Sources" list left out; and what each ref is. */
export function outline(body: Block[]): { text: string; refs: Map<string, Block> } {
  const refs = new Map<string, Block>();
  const lines: string[] = [];
  const span = sourcesSpan(body);
  const walk = (blocks: Block[], depth: number, top: boolean) => {
    blocks.forEach((b, i) => {
      if (top && span && i >= span.heading && i < span.end) return;
      const text = blockPlainText(b).replace(/\s+/g, " ").trim();
      if (!text && !b.children?.length && b.type === "paragraph") return;
      const ref = `b${refs.size + 1}`;
      refs.set(ref, b);
      const level = b.type === "heading" ? ` h${(b.props as { level?: number } | undefined)?.level ?? 2}` : "";
      const shown = text.length > MAX_LINE ? `${text.slice(0, MAX_LINE)}…` : text;
      lines.push(`${"  ".repeat(depth)}${ref} [${TYPE_LABEL[b.type ?? "paragraph"] ?? b.type}${level}] ${shown}`);
      if (b.children?.length) walk(b.children, depth + 1, false);
    });
  };
  walk(body, 0, true);
  return { text: lines.join("\n"), refs };
}

/** The placing call's answer as pieces: where each goes and its markdown.
 * An answer with no "@after" line goes at the end. */
export function parsePlacement(reply: string): { after: string; markdown: string }[] {
  const pieces: { after: string; markdown: string }[] = [];
  let current: { after: string; lines: string[] } | null = null;
  const close = () => {
    if (current && current.lines.join("\n").trim()) pieces.push({ after: current.after, markdown: current.lines.join("\n").trim() });
  };
  for (const line of reply.replace(/\r/g, "").split("\n")) {
    const m = line.match(/^\s*@after\s+(\S+)\s*$/i);
    if (m) {
      close();
      current = { after: m[1].toLowerCase(), lines: [] };
    } else {
      (current ??= { after: "end", lines: [] }).lines.push(line);
    }
  }
  close();
  return pieces;
}

/** Every block in `blocks` and under it gets an id, so the editor keeps it
 * and Undo can find it. */
function withIds(blocks: Block[]): Block[] {
  return blocks.map((b) => ({ ...b, id: randomUUID(), ...(b.children?.length ? { children: withIds(b.children) } : {}) }));
}

/** The array `target` sits in, anywhere in the tree. */
function parentOf(blocks: Block[], target: Block): Block[] | null {
  if (blocks.includes(target)) return blocks;
  for (const b of blocks) {
    const found = b.children?.length ? parentOf(b.children, target) : null;
    if (found) return found;
  }
  return null;
}

/** Drops a lone empty paragraph (an empty findings text) before inserting. */
const blank = (body: Block[]) => body.every((b) => b.type === "paragraph" && !blockPlainText(b).trim() && !b.children?.length);

/**
 * `body` with the follow-up's write-up inserted where the placing call put
 * it, and the new sources added to the "Sources" list. Returns the new
 * body and the ids of the top-level blocks it inserted (the marked ones).
 * `refs` are from `outline` of this same body.
 */
export function insertWriteUp(
  body: Block[],
  refs: Map<string, Block>,
  reply: string,
  findings: CitedFinding[]
): { body: Block[]; inserted: string[] } {
  const next: Block[] = blank(body) ? [] : body;
  const used = new Set<number>();
  const inserted: string[] = [];
  // Inserted in order, so pieces after the same block keep their order.
  const lastAfter = new Map<Block, Block>();
  for (const piece of parsePlacement(reply)) {
    const blocks = withIds(markdownToBlocks(piece.markdown, findings, used) as Block[]);
    if (!blocks.length) continue;
    inserted.push(...blocks.map((b) => b.id!));
    const anchor = refs.get(piece.after);
    const parent = anchor ? parentOf(next, lastAfter.get(anchor) ?? anchor) : null;
    if (anchor && parent) {
      const at = parent.indexOf(lastAfter.get(anchor) ?? anchor) + 1;
      parent.splice(at, 0, ...blocks);
      lastAfter.set(anchor, blocks[blocks.length - 1]);
    } else {
      // "end", or a ref it wasn't given: at the end, above the sources.
      const span = sourcesSpan(next);
      next.splice(span ? span.heading : next.length, 0, ...blocks);
    }
  }
  if (!inserted.length) return { body, inserted };

  const listed = new Set<string>();
  const span = sourcesSpan(next);
  if (span) {
    for (const b of next.slice(span.heading + 1, span.end)) {
      for (const c of Array.isArray(b.content) ? (b.content as { type?: string; href?: string }[]) : []) {
        if (c.type === "link" && c.href) listed.add(c.href);
      }
    }
  }
  const fresh = withIds(citedSources(used, findings).filter((f) => !listed.has(f.url)).map(sourceBullet) as Block[]);
  if (fresh.length) {
    inserted.push(...fresh.map((b) => b.id!));
    if (span) next.splice(span.end, 0, ...fresh);
    else {
      const heading = withIds([{ type: "heading", props: { level: 3 }, content: [{ type: "text", text: "Sources", styles: {} }] } as unknown as Block])[0];
      inserted.push(heading.id!);
      next.push(heading, ...fresh);
    }
  }
  return { body: next, inserted };
}
