import { randomUUID } from "node:crypto";
import type { ResearchSuggestion } from "@/app/lib/writing-os/types";

// The loop's closing reply (rules.md, "Stop"): what in the brief it couldn't
// source, then up to four threads it left underexplored. Those become the
// item's suggestions (RESEARCH_SPEC.md, decision 23): the writer explores
// one as a follow-up, or removes it.

/** Most suggestions an item keeps at once. */
export const MAX_SUGGESTIONS = 6;
/** Most a single run adds. */
const PER_RUN = 4;

/** The loop's closing reply as what's missing (empty for nothing) and its
 * leads. A reply not in the form is all "missing", with no leads. */
export function parseLoopReply(text: string): { missing: string; leads: Omit<ResearchSuggestion, "id">[] } {
  const lines = text.replace(/\r/g, "").split("\n");
  const at = lines.findIndex((l) => /^\s*\**\s*explore further\s*\**\s*:?\s*\**\s*$/i.test(l));
  const head = (at < 0 ? lines : lines.slice(0, at)).join(" ").replace(/\s+/g, " ").trim();
  const missing = head.replace(/^\**\s*missing\s*\**\s*:\s*\**\s*/i, "").trim();
  const leads: Omit<ResearchSuggestion, "id">[] = [];
  if (at >= 0) {
    for (const line of lines.slice(at + 1)) {
      const m = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
      if (!m) continue;
      const [ask, ...why] = m[1].split("|");
      const q = ask.replace(/\*\*/g, "").replace(/\s+/g, " ").trim().slice(0, 300);
      if (!q) continue;
      const w = why.join("|").replace(/\s+/g, " ").trim().slice(0, 200);
      leads.push({ ask: q, ...(w ? { why: w } : {}) });
      if (leads.length >= PER_RUN) break;
    }
  }
  const nothing = /^(nothing|none|nothing missing|n\/a)\.?$/i.test(missing);
  return { missing: nothing ? "" : missing, leads };
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** `leads` as suggestions after `kept` (none of them repeated, nor any
 * already asked as a follow-up), capped at MAX_SUGGESTIONS. */
export function mergeSuggestions(
  kept: ResearchSuggestion[],
  leads: Omit<ResearchSuggestion, "id">[],
  asked: string[] = []
): ResearchSuggestion[] {
  const seen = new Set([...kept.map((s) => key(s.ask)), ...asked.map(key)]);
  const out = [...kept];
  for (const l of leads) {
    if (out.length >= MAX_SUGGESTIONS) break;
    const k = key(l.ask);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push({ id: randomUUID().slice(0, 8), ...l });
  }
  return out;
}
