import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod/v4";
import { vault } from "@/lib/vault/store";
import { findSourceByUrl, normalizeUrl, saveSource, type Source } from "@/lib/vault/sources";
import { addFinding, findingsOf } from "@/lib/vault/research";
import { fetchPage, pagePart, PageError, quoteIsIn, normalizeForQuote } from "./page";

// The research loop's own tools (artifacts/RESEARCH_SPEC.md, decisions 9
// and 17), as one in-process server: `read_source` fetches and cleans a page
// on our server and saves it as a source; `record_finding` saves a claim
// with its passage, refusing a passage that isn't word for word in the page.

export const SERVER_NAME = "research";
export const TOOL_NAMES = ["read_source", "record_finding"];

/** Longest passage a finding may carry: a sentence or two. */
const MAX_QUOTE = 600;

export interface ToolEvents {
  onRead?: (source: Source) => void;
  /** How many findings this run has recorded so far. */
  onFinding?: (count: number) => void;
}

const text = (t: string, isError = false) => ({ content: [{ type: "text" as const, text: t }], ...(isError ? { isError: true } : {}) });

/** The tools for one run of one research item. `run` is the follow-up it
 * is for, if any: its findings carry it, since follow-ups run side by side. */
export function researchServer(researchId: string, signal: AbortSignal, events: ToolEvents = {}, run?: string) {
  let recorded = 0;
  const readSource = tool(
    "read_source",
    "Read a web page in full: fetches it, saves it as a source, and returns its cleaned text. Long pages come in parts; pass `part` to read further. Read only pages worth citing.",
    { url: z.string().describe("The page's full url"), part: z.number().int().min(1).optional().describe("Which part to read, from 1 (default 1)") },
    async ({ url, part }) => {
      const store = await vault();
      let source = await findSourceByUrl(store, url);
      if (!source) {
        try {
          const page = await fetchPage(url, signal);
          // Saved under the url it was asked for, and found by it next time.
          source = await saveSource(store, { ...page, url: normalizeUrl(url) });
        } catch (err) {
          if (err instanceof PageError) return text(`Couldn't read ${url}: ${err.message}`, true);
          throw err;
        }
      }
      events.onRead?.(source);
      const p = pagePart(source.text, part ?? 1);
      const more = p.part < p.parts ? `\nPart ${p.part} of ${p.parts}. For more, read_source with part: ${p.part + 1}.` : p.parts > 1 ? `\nPart ${p.part} of ${p.parts} (the last).` : "";
      return text(`${source.title} (${source.site})\n${source.url}${more}\n\n${p.text}`);
    }
  );

  const recordFinding = tool(
    "record_finding",
    "Record one finding: a claim in plain words, the passage that supports it copied word for word from a page you read with read_source, and that page's url. It is saved at once.",
    {
      claim: z.string().describe("The finding, in one or two plain sentences, saying no more than the passage supports"),
      quote: z.string().describe("The supporting passage, word for word from the page (a sentence or two)"),
      url: z.string().describe("The url of the page the passage is from, as you read it"),
    },
    async ({ claim, quote, url }) => {
      if (!claim.trim()) return text("The claim is empty.", true);
      if (quote.length > MAX_QUOTE) return text(`The passage is too long (${quote.length} characters); quote only the sentence or two that supports the claim.`, true);
      const store = await vault();
      const source = await findSourceByUrl(store, url);
      if (!source) return text(`${url} hasn't been read. Read it with read_source first, then quote from it.`, true);
      if (!quoteIsIn(quote, source.text)) {
        return text("That passage isn't word for word in the page. Copy it exactly from the text read_source returned, or record a passage that is there.", true);
      }
      const item = await store.get(researchId);
      if (!item) return text("The research item is gone; stop.", true);
      const q = normalizeForQuote(quote);
      if (findingsOf(item).some((f) => f.source === source.id && normalizeForQuote(f.quote) === q)) {
        return text("Already recorded.");
      }
      await addFinding(researchId, { claim: claim.trim(), quote: quote.trim(), source: source.id, ...(run ? { run } : {}) });
      recorded += 1;
      events.onFinding?.(recorded);
      return text(`Recorded (${recorded} so far).`);
    }
  );

  return createSdkMcpServer({ name: SERVER_NAME, version: "1.0.0", tools: [readSource, recordFinding] });
}
