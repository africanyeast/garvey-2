import { readFile } from "node:fs/promises";
import matter from "gray-matter";
import { completeLogged } from "@/lib/ai/logged";

// Synonyms: other words for the one selected, or the word, phrase or idiom
// the writer describes, fitting the sentence it's for.

export interface WordOption {
  text: string;
  /** What it means, in a few words. Only with a description to check it against. */
  note?: string;
}

const ROLE =
  "You help a writer find the right word, phrase or idiom for the text they are writing, register-appropriate for the given style and natural in the containing block.";
const FOR_SELECTION =
  "Suggest alternative words or phrases for the selected text. List every genuinely fitting alternative exhaustively, up to 50 — don't pad with a loose or unrelated one just to reach 20, and don't stop early if more good ones exist below that cap. Most fitting first." +
  '\n\nReply with ONLY a JSON array of strings, e.g. ["word one", "word two"]. No prose, no markdown fences.';
const FOR_REQUEST =
  "Follow the writer's request. Offer the few candidates that genuinely fit, normally 5 to 8 unless the request says otherwise, best first. Inflect each so it can be dropped straight into the containing block (tense, number, grammar), and give it a short note of at most 12 words saying what it means." +
  '\n\nReply with ONLY a JSON array of objects, e.g. [{"text": "word one", "note": "what it means"}]. No prose, no markdown fences.';

/** The writer's style profile (`.os/styles/default.md`) as prose, or
 * nothing if there isn't one. */
async function style(): Promise<string> {
  let data: Record<string, unknown>;
  try {
    const { STYLE_PATH } = await import("@/lib/vault/paths");
    data = matter(await readFile(STYLE_PATH, "utf-8")).data;
  } catch {
    return "";
  }
  const text = (key: string) => {
    const v = data[key];
    return Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : "";
  };
  const lines = [
    ["Tone", text("tone")],
    ["Sentence length", text("sentence_length")],
    ["Avoid these words", text("avoid_words")],
    ["Preferred transitions", text("preferred_transitions")],
    ["Structural habits", text("structural_habits")],
    ["Register", text("register")],
  ].flatMap(([label, value]) => (value ? [`${label}: ${value}`] : []));
  const samples = Array.isArray(data.writing_samples) ? data.writing_samples : [];
  if (samples.length) lines.push("Writing samples in this voice:", ...samples.map((s) => `- ${s}`));
  return lines.join("\n");
}

/** Best-effort recovery for a reply that isn't strict JSON: strips a fence,
 * accepts bare strings or `{ text, note }` objects, then falls back to
 * splitting on newlines and commas. */
export function parseWordOptions(reply: string): WordOption[] {
  const unfenced = reply.replace(/^\s*```[a-z]*\s*|\s*```\s*$/gi, "");
  try {
    const parsed = JSON.parse(unfenced);
    if (Array.isArray(parsed)) {
      return parsed.flatMap((item): WordOption[] => {
        if (typeof item === "string") return item.trim() ? [{ text: item }] : [];
        if (item && typeof item.text === "string" && item.text.trim()) {
          return [{ text: item.text, ...(typeof item.note === "string" && item.note.trim() ? { note: item.note } : {}) }];
        }
        return [];
      });
    }
  } catch {
    // fall through to the line/comma-based recovery below
  }
  return unfenced
    .split(/\r?\n|,/)
    .map((s) => s.replace(/^[\s"'\-\d.)[\]]+|["'\s[\]]+$/g, ""))
    .filter(Boolean)
    .map((text) => ({ text }));
}

/** `selection` alone asks for other words for it; `request` is the writer's
 * own description of what they're after. `block` is the text around it. */
export async function suggestWords(
  input: { selection?: string; request?: string; block: string },
  signal: AbortSignal
): Promise<WordOption[]> {
  const { selection, request, block } = input;
  const reply = await completeLogged("synonyms", request ? `Find: ${request}` : `Alternatives for “${selection}”`, {
    system: [await style(), ROLE, request ? FOR_REQUEST : FOR_SELECTION].filter(Boolean).join("\n\n"),
    prompt: [selection && `Selected text: "${selection}"`, request && `Request: ${request}`, `Containing block: "${block}"`]
      .filter(Boolean)
      .join("\n"),
    // A bounded word-choice call: the cheapest model, no thinking.
    model: "claude-haiku-4-5",
    effort: "low",
    thinking: false,
    signal,
  });
  return parseWordOptions(reply);
}
