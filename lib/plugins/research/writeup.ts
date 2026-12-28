import type { DraftPartialBlock } from "@/app/lib/writing-os/schema";
import type { ResearchFinding } from "@/app/lib/writing-os/types";

// The write-up (artifacts/RESEARCH_SPEC.md, "Token efficiency" 4): a small
// one-shot call that sees only the brief and the recorded findings, never
// the loop's searches and pages. It answers in plain markdown citing
// findings as [F3]; this turns that into blocks, each citation a source
// chip carrying its passage (decision 8), with the sources listed at the
// bottom.

export interface CitedFinding extends ResearchFinding {
  title: string;
  site: string;
  url: string;
}

/** The findings as the write-up is given them, numbered from 1. */
export function findingsText(findings: CitedFinding[]): string {
  return findings
    .map((f, i) => `[F${i + 1}] ${f.claim}\n  Passage: "${f.quote}"\n  Source: ${f.title || f.site} (${f.site})`)
    .join("\n\n");
}

type Inline = Record<string, unknown>;

const textNode = (text: string, styles: Record<string, boolean> = {}): Inline => ({ type: "text", text, styles });

/** A source chip: inline content of the draft schema's `source` type. */
export const chipNode = (f: CitedFinding): Inline => ({ type: "source", props: { source: f.source, quote: f.quote, site: f.site } });

/** One line's inline content: **bold**, *italic*, and [F3] / [F3, F5]
 * citations as chips. A number the write-up wasn't given is dropped. */
export function inlineContent(line: string, findings: CitedFinding[], used: Set<number>): Inline[] {
  const out: Inline[] = [];
  const re = /\[(F\d+(?:\s*[,;]\s*F?\d+)*)\]|\*\*([^*]+)\*\*|(?<![*\w])\*([^*\n]+)\*(?![*\w])/g;
  let at = 0;
  const pushText = (s: string, styles?: Record<string, boolean>) => {
    if (s) out.push(textNode(s, styles));
  };
  for (const m of line.matchAll(re)) {
    const before = line.slice(at, m.index);
    at = m.index + m[0].length;
    if (m[1]) {
      // A chip sits right after the word it cites: no space before it.
      pushText(before.replace(/\s+$/, ""));
      for (const n of m[1].split(/[,;]/).map((x) => Number(x.trim().replace(/^F/, "")))) {
        const f = findings[n - 1];
        if (!f) continue;
        used.add(n - 1);
        out.push(chipNode(f));
      }
    } else {
      pushText(before);
      if (m[2]) pushText(m[2], { bold: true });
      else if (m[3]) pushText(m[3], { italic: true });
    }
  }
  pushText(line.slice(at));
  // Merge neighbouring plain text, and drop a chip-only line's stray space.
  const merged: Inline[] = [];
  for (const n of out) {
    const last = merged[merged.length - 1];
    if (n.type === "text" && last?.type === "text" && JSON.stringify(last.styles) === JSON.stringify(n.styles)) {
      last.text = `${last.text as string}${n.text as string}`;
    } else merged.push(n);
  }
  return merged;
}

interface Item {
  block: DraftPartialBlock;
  indent: number;
}

/** The write-up's markdown as blocks, with the sources it cites listed
 * under a "Sources" heading. */
export function writeUpToBlocks(markdown: string, findings: CitedFinding[]): DraftPartialBlock[] {
  const used = new Set<number>();
  const top = markdownToBlocks(markdown, findings, used);
  const sources = citedSources(used, findings);
  if (sources.length) {
    top.push({ type: "heading", props: { level: 3 }, content: [textNode("Sources")] } as unknown as DraftPartialBlock);
    top.push(...sources.map(sourceBullet));
  }
  return top;
}

/** The sources the findings numbered in `used` are from, each once, in the
 * order first cited. */
export function citedSources(used: Set<number>, findings: CitedFinding[]): CitedFinding[] {
  const sources = new Map<string, CitedFinding>();
  for (const i of [...used].sort((a, b) => a - b)) if (!sources.has(findings[i].source)) sources.set(findings[i].source, findings[i]);
  return [...sources.values()];
}

/** One line of the "Sources" list: the page's title, linked, and its site. */
export const sourceBullet = (f: CitedFinding): DraftPartialBlock =>
  ({
    type: "bulletListItem",
    content: [{ type: "link", href: f.url, content: [textNode(f.title || f.url)] }, textNode(` — ${f.site}`)],
  }) as unknown as DraftPartialBlock;

/** Markdown as blocks, citations as chips; the findings cited are added
 * to `used` (by index). */
export function markdownToBlocks(markdown: string, findings: CitedFinding[], used: Set<number>): DraftPartialBlock[] {
  const top: DraftPartialBlock[] = [];
  const stack: Item[] = [];
  let para: string[] = [];

  const block = (type: string, line: string, props?: Record<string, unknown>) =>
    ({ type, ...(props ? { props } : {}), content: inlineContent(line, findings, used) }) as unknown as DraftPartialBlock;
  // A markdown table ("| a | b |" rows, a "|---|" line under the header)
  // as the editor's table, its first row the header.
  let rows: string[][] = [];
  const flushTable = () => {
    if (!rows.length) return;
    const width = Math.max(...rows.map((r) => r.length));
    top.push({
      type: "table",
      content: {
        type: "tableContent",
        headerRows: 1,
        rows: rows.map((r) => ({ cells: Array.from({ length: width }, (_, i) => inlineContent(r[i] ?? "", findings, used)) })),
      },
    } as unknown as DraftPartialBlock);
    rows = [];
  };
  const flush = () => {
    if (para.length) top.push(block("paragraph", para.join(" ")));
    para = [];
    flushTable();
  };

  for (const raw of markdown.replace(/\r/g, "").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (/^\s*\|.*\|$/.test(line)) {
      if (para.length) {
        top.push(block("paragraph", para.join(" ")));
        para = [];
      }
      stack.length = 0;
      const cells = line.trim().slice(1, -1).split("|").map((c) => c.trim());
      if (!cells.every((c) => /^:?-{3,}:?$/.test(c))) rows.push(cells);
      continue;
    }
    flushTable();
    if (!line.trim()) {
      flush();
      stack.length = 0;
      continue;
    }
    const heading = line.match(/^\s*(#{1,6})\s+(.*)$/);
    const list = line.match(/^(\s*)(?:([-*+])|(\d+)[.)])\s+(.*)$/);
    const quote = line.match(/^\s*>\s?(.*)$/);
    if (heading) {
      flush();
      stack.length = 0;
      top.push(block("heading", heading[2].replace(/\s*#+$/, ""), { level: heading[1].length <= 2 ? 2 : 3 }));
    } else if (list) {
      flush();
      const indent = list[1].replace(/\t/g, "  ").length;
      const b = block(list[2] ? "bulletListItem" : "numberedListItem", list[4]);
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      const parent = stack[stack.length - 1];
      if (parent) {
        const p = parent.block as { children?: DraftPartialBlock[] };
        (p.children ??= []).push(b);
      } else top.push(b);
      stack.push({ block: b, indent });
    } else if (quote) {
      flush();
      stack.length = 0;
      top.push(block("quote", quote[1]));
    } else if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flush();
      stack.length = 0;
    } else if (stack.length && /^\s+/.test(raw)) {
      // A list item's wrapped continuation.
      const item = stack[stack.length - 1].block as { content: Inline[] };
      item.content.push(textNode(" "), ...inlineContent(line.trim(), findings, used));
    } else {
      stack.length = 0;
      para.push(line.trim());
    }
  }
  flush();
  return top;
}
