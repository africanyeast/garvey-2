import { flattenBlocksToMarkdown } from "./blockText";
import type { DraftPartialBlock } from "./schema";
import type { Attachment } from "./types";

// Exporting notes as one markdown file — meant to be handed to an LLM as
// context, so it's plain and predictable: a short header, then each note
// as its own "## Note N" with its date, its tags (when it has any), its
// text, and its attachments (with any transcript inline).

export interface ExportableNote {
  body: DraftPartialBlock[];
  time: string;
  resolved?: boolean;
  tags: { text: string }[];
  attachments?: Attachment[];
}

/** Blocks as markdown, nested children (sub-list items) indented under
 * their parent. */
export function blocksMarkdown(blocks: DraftPartialBlock[], depth = 0): string {
  const pad = "  ".repeat(depth);
  return blocks
    .map((b) => {
      const own = flattenBlocksToMarkdown([b])
        .split("\n")
        .map((l) => (l ? pad + l : l))
        .join("\n");
      const children = (b as { children?: DraftPartialBlock[] }).children ?? [];
      return children.length ? `${own}\n${blocksMarkdown(children, depth + 1)}` : own;
    })
    .filter((s) => s.trim())
    .join(depth ? "\n" : "\n\n");
}

export function formatTime(time: string): string {
  const d = new Date(time);
  if (Number.isNaN(d.getTime())) return time;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function attachmentMarkdown(a: Attachment): string {
  const line = `- ${a.kind}: [${a.label || a.url}](${a.url})`;
  const transcript = a.transcription ? blocksMarkdown(a.transcription.blocks).trim() : "";
  if (!transcript) return line;
  return `${line}\n\n  Transcript:\n\n${transcript
    .split("\n")
    .map((l) => (l ? `  ${l}` : l))
    .join("\n")}`;
}

export function notesToMarkdown(notes: ExportableNote[], opts: { title?: string; now?: Date } = {}): string {
  const now = opts.now ?? new Date();
  const title = opts.title ?? "Notes";
  const header = `# ${title}\n\nExported ${formatTime(now.toISOString())} · ${notes.length} ${notes.length === 1 ? "note" : "notes"}`;
  const parts = notes.map((n, i) => noteMarkdown(n, `## Note ${i + 1}`));
  return [header, ...parts].join("\n\n---\n\n") + "\n";
}

/** One note under `heading`: its date, its tags (when it has any), any
 * `extra` lines (e.g. where else it's tagged), its text, its attachments. */
export function noteMarkdown(n: ExportableNote, heading: string, extra: string[] = []): string {
  const lines = [heading, "", `Date: ${formatTime(n.time)}${n.resolved ? " (closed)" : ""}`];
  const tags = [...new Set(n.tags.map((t) => t.text.trim()).filter(Boolean))];
  if (tags.length) lines.push(`Tags: ${tags.join(", ")}`);
  lines.push(...extra);
  const body = blocksMarkdown(n.body).trim();
  lines.push("", body || "_(empty)_");
  if (n.attachments?.length) lines.push("", "Attachments:", "", ...n.attachments.map(attachmentMarkdown));
  return lines.join("\n");
}

/** A filename-safe slug of `s`. */
export function fileSlug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "notes"
  );
}

/** Saves `text` as a .md download in the browser. */
export function downloadMarkdown(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".md") ? filename : `${filename}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
