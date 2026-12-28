import type { Attachment } from "./types";
import type { MentionTarget } from "./mentions";

/** An unsent composer: its words, tags and files. */
export interface ComposerDraft {
  text: string;
  links: MentionTarget[];
  attachments: Attachment[];
}

/** Every unsent draft, by kind and then by where it's written
 * (`noteScopeKey`): the note composer and the research composer under the
 * same list keep separate drafts. */
export interface ComposerDrafts {
  note: Record<string, ComposerDraft>;
  research: Record<string, ComposerDraft>;
}

const STORAGE_KEY = "garvey:composer-drafts:v1";

export const EMPTY_DRAFTS: ComposerDrafts = { note: {}, research: {} };

export function isEmptyDraft(d: ComposerDraft): boolean {
  return !d.text && d.links.length === 0 && d.attachments.length === 0;
}

/** Drafts saved in this browser, so a reload or a restart doesn't lose
 * what was typed. Empty when storage is unavailable or unreadable. */
export function loadComposerDrafts(): ComposerDrafts {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_DRAFTS;
    const parsed = JSON.parse(raw) as Partial<ComposerDrafts>;
    const clean = (m: unknown): Record<string, ComposerDraft> => {
      if (!m || typeof m !== "object") return {};
      const out: Record<string, ComposerDraft> = {};
      for (const [k, v] of Object.entries(m as Record<string, Partial<ComposerDraft>>)) {
        if (!v || typeof v !== "object") continue;
        out[k] = {
          text: typeof v.text === "string" ? v.text : "",
          links: Array.isArray(v.links) ? v.links : [],
          attachments: Array.isArray(v.attachments) ? v.attachments : [],
        };
      }
      return out;
    };
    return { note: clean(parsed.note), research: clean(parsed.research) };
  } catch {
    return EMPTY_DRAFTS;
  }
}

/** Saves every non-empty draft; one cleared to nothing is dropped. */
export function saveComposerDrafts(drafts: ComposerDrafts): void {
  const prune = (m: Record<string, ComposerDraft>) =>
    Object.fromEntries(Object.entries(m).filter(([, d]) => !isEmptyDraft(d)));
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ note: prune(drafts.note), research: prune(drafts.research) }));
  } catch {}
}
