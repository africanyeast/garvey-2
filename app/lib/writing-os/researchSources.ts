import type { DraftPartialBlock } from "./schema";
import { blockPlainText } from "./blockText";

// The "Sources" list at the foot of research findings: a "Sources" heading
// and the bullets under it, each a cited page. The write-up adds it and a
// follow-up adds to it (lib/plugins/research); the opened item hides it
// until asked (RESEARCH_SPEC.md, decision 24).

type Block = DraftPartialBlock & { id?: string; type?: string };

const isSourcesHeading = (b: Block) => b.type === "heading" && blockPlainText(b).trim().toLowerCase() === "sources";

/** Where the list is among the top-level blocks: its heading's index and
 * the index after its last bullet. */
export function sourcesSpan(body: DraftPartialBlock[]): { heading: number; end: number } | null {
  const blocks = body as Block[];
  const heading = blocks.findIndex(isSourcesHeading);
  if (heading < 0) return null;
  let end = heading + 1;
  while (end < blocks.length && blocks[end].type === "bulletListItem") end++;
  return { heading, end };
}
