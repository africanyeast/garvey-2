import { type Store, type Thing } from "@/lib/store";
import { vault } from "./store";
import { parseBody, serializeBody } from "./blocks";
import { blockPlainText } from "@/app/lib/writing-os/blockText";
import { byId, insertionsOf, toResearch } from "./shapes";
import { checkNoteLinks, setNoteLinks } from "./notes";
import { mergeSuggestions } from "@/lib/plugins/research/leads";
import type { Research, ResearchFinding, ResearchFollowup, ResearchInsertion, ResearchRunStats, ResearchStatus, ResearchSuggestion } from "@/app/lib/writing-os/types";
import type { DraftPartialBlock } from "@/app/lib/writing-os/schema";

// Research (artifacts/RESEARCH_SPEC.md): its own kind of thing, tagged
// exactly like a note (the same `filed-under` / `about` links, checked by
// the same code). The brief is the writer's free text, block JSON in the
// header; the findings are the body. A run (Phase 2, lib/plugins/research)
// saves each finding to the header as it is recorded, then writes the body
// from them; a later run's write-up waits in `proposal` for the writer.

export async function liveResearch(store: Store, id: string): Promise<Thing | null> {
  const t = await store.get(id);
  return t && t.header.kind === "research" && t.header.trashed_at === null ? t : null;
}

/** Every live research item, oldest first. */
export async function listResearch(): Promise<Research[]> {
  const store = await vault();
  return (await store.list({ kind: "research" })).map(toResearch).sort(byId);
}

export async function createResearch(input: { brief?: DraftPartialBlock[]; links?: unknown }): Promise<Research> {
  const store = await vault();
  const links = await checkNoteLinks(store, input.links ?? []);
  const t = await store.create({
    kind: "research",
    body: serializeBody([]),
    links,
    fields: { brief: serializeBody(input.brief ?? []), status: "idle", resolved: false },
  });
  return toResearch(t);
}

export async function updateResearch(
  id: string,
  patch: {
    brief?: DraftPartialBlock[];
    body?: DraftPartialBlock[];
    resolved?: boolean;
    pinned?: boolean;
    links?: unknown;
    /** null: every follow-up's insertions stop being marked. */
    inserted?: null;
    /** One follow-up's insertions (its id) stop being marked. */
    settle?: string;
  }
): Promise<Research | null> {
  const store = await vault();
  if (!(await liveResearch(store, id))) return null;
  // As for a note: links only when sent, and pinning isn't an edit.
  const links = patch.links !== undefined ? await checkNoteLinks(store, patch.links) : null;
  const pinOnly = Object.entries(patch).every(([k, v]) => k === "pinned" || k === "inserted" || k === "settle" || v === undefined);
  const t = await store.update(
    id,
    (t) => {
      if (patch.brief) t.header.brief = serializeBody(patch.brief);
      if (patch.body) t.body = serializeBody(patch.body);
      // Kept or undone: a follow-up's insertions stop being marked.
      if (patch.inserted === null) delete t.header.inserted;
      if (patch.settle !== undefined) setInsertionsOn(t, insertionsOf(t).filter((i) => i.id !== patch.settle));
      if (patch.resolved !== undefined) t.header.resolved = patch.resolved;
      if (patch.pinned === true) t.header.pinned = true;
      else if (patch.pinned === false) delete t.header.pinned;
      return links ? setNoteLinks(t, links) : t;
    },
    { touch: !pinOnly }
  );
  return t ? toResearch(t) : null;
}

/** Trash is a flag, as for a note; restoring goes through `restoreNote`. */
export async function trashResearch(id: string): Promise<boolean> {
  const store = await vault();
  if (!(await liveResearch(store, id))) return false;
  await store.trash(id);
  return true;
}

/** What a run has recorded so far on an item. */
export function findingsOf(t: Thing): ResearchFinding[] {
  const raw = t.header.findings;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (f): f is ResearchFinding => !!f && typeof f.claim === "string" && typeof f.quote === "string" && typeof f.source === "string"
  );
}

/** Saves one finding as it is recorded (decision 10), with a `cites` link
 * to its source. Not an edit by the writer, so the time isn't touched.
 * Returns how many findings the item now has. */
export async function addFinding(id: string, finding: ResearchFinding): Promise<number> {
  const store = await vault();
  let count = 0;
  await store.update(
    id,
    (t) => {
      const findings = [...findingsOf(t), finding];
      count = findings.length;
      t.header.findings = findings;
      if (!t.header.links.some((l) => l.rel === "cites" && l.to.id === finding.source)) {
        t.header.links = [...t.header.links, { rel: "cites", to: { id: finding.source } }];
      }
      return t;
    },
    { touch: false }
  );
  return count;
}

/** Where a run stands, on the item (decision 16). */
export async function setRunState(
  id: string,
  state: { status: ResearchStatus; ranAt?: string; run?: ResearchRunStats; error?: string | null }
): Promise<Research | null> {
  const store = await vault();
  const t = await store.update(
    id,
    (t) => {
      t.header.status = state.status;
      if (state.ranAt) t.header.ran_at = state.ranAt;
      if (state.run) t.header.run = state.run;
      if (state.error) t.header.error = state.error;
      else if (state.error === null) delete t.header.error;
      return t;
    },
    { touch: false }
  );
  return t ? toResearch(t) : null;
}

/** A run's write-up: the body, when it has nothing in it yet; otherwise a
 * proposal beside it, so a later run never overwrites what the writer has
 * (decision 11). */
export async function saveWriteUp(id: string, blocks: DraftPartialBlock[]): Promise<"body" | "proposal" | null> {
  const store = await vault();
  let where: "body" | "proposal" | null = null;
  await store.update(id, (t) => {
    const empty = !parseBody(t.body).some((b) => blockPlainText(b).trim() || (b.type && b.type !== "paragraph"));
    where = empty ? "body" : "proposal";
    if (empty) t.body = serializeBody(blocks);
    else t.header.proposal = serializeBody(blocks);
    return t;
  });
  return where;
}

/** The writer's answer to a later run's write-up: take it in place of the
 * findings, or let it go. */
export async function settleProposal(id: string, accept: boolean): Promise<Research | null> {
  const store = await vault();
  if (!(await liveResearch(store, id))) return null;
  const t = await store.update(id, (t) => {
    if (accept && typeof t.header.proposal === "string") t.body = t.header.proposal;
    delete t.header.proposal;
    return t;
  });
  return t ? toResearch(t) : null;
}

/**
 * A follow-up asked (Phase 3), kept on the item so the brief's later runs
 * cover it too. Follow-ups run side by side, so asking one leaves the
 * others' insertions marked. The item reads as running while any goes;
 * where it stood before the first is kept, to go back to after the last
 * (`endFollowup`).
 */
export async function addFollowup(id: string, followup: ResearchFollowup, suggestion?: string): Promise<void> {
  const store = await vault();
  await store.update(
    id,
    (t) => {
      t.header.followups = [...followupsOf(t), followup];
      if (t.header.status !== "running") {
        t.header.resume = { status: t.header.status ?? "idle", ...(typeof t.header.error === "string" ? { error: t.header.error } : {}) };
      }
      t.header.status = "running";
      // A suggestion explored becomes this follow-up.
      if (suggestion) setSuggestionsOn(t, suggestionsOf(t).filter((s) => s.id !== suggestion));
      return t;
    },
    { touch: false }
  );
}

/**
 * A follow-up has ended: how, on its own line (`outcome`, unset when it
 * simply finished), and its stats as the item's last run. With others
 * still going (`last` false) the item stays running; after the last, it
 * goes back to where it stood before the follow-ups.
 */
export async function endFollowup(
  id: string,
  followup: string,
  end: { outcome?: "stopped" | "failed"; error?: string; run: ResearchRunStats; ranAt: string; last: boolean }
): Promise<void> {
  const store = await vault();
  await store.update(
    id,
    (t) => {
      t.header.followups = followupsOf(t).map((f) => {
        if (f.id !== followup) return f;
        const { outcome: _o, error: _e, ...rest } = f;
        return { ...rest, ...(end.outcome ? { outcome: end.outcome } : {}), ...(end.error ? { error: end.error } : {}) };
      });
      t.header.run = end.run;
      t.header.ran_at = end.ranAt;
      if (end.last) {
        const resume = (t.header.resume ?? {}) as { status?: ResearchStatus; error?: string };
        t.header.status = resume.status && resume.status !== "running" && resume.status !== "idle" ? resume.status : "done";
        if (resume.error) t.header.error = resume.error;
        else delete t.header.error;
        delete t.header.resume;
      }
      return t;
    },
    { touch: false }
  );
}

function setInsertionsOn(t: Thing, list: ResearchInsertion[]) {
  if (list.length) t.header.inserted = list;
  else delete t.header.inserted;
}

/** The follow-ups asked on an item, oldest first. */
export function followupsOf(t: Thing): ResearchFollowup[] {
  const raw = t.header.followups;
  return Array.isArray(raw) ? raw.filter((f): f is ResearchFollowup => !!f && typeof f.ask === "string") : [];
}

/**
 * A follow-up's write-up, put into the findings. `place` gets the findings
 * as they are now (the writer's edits included, read at the last moment)
 * and returns them with the new blocks inserted and the ids of what it
 * inserted; those are marked for Keep / Undo.
 */
export async function saveInsertions(
  id: string,
  followup: { id: string; ask: string },
  place: (body: DraftPartialBlock[]) => { body: DraftPartialBlock[]; inserted: string[] }
): Promise<number> {
  const store = await vault();
  let count = 0;
  await store.update(id, (t) => {
    const { body, inserted } = place(parseBody(t.body));
    count = inserted.length;
    if (!count) return t;
    t.body = serializeBody(body);
    setInsertionsOn(t, [...insertionsOf(t), { id: followup.id, ask: followup.ask, blocks: inserted }]);
    return t;
  });
  return count;
}

/** The threads the runs suggest exploring further (decision 23). */
export function suggestionsOf(t: Thing): ResearchSuggestion[] {
  const raw = t.header.suggestions;
  return Array.isArray(raw) ? raw.filter((s): s is ResearchSuggestion => !!s && typeof s.id === "string" && typeof s.ask === "string") : [];
}

function setSuggestionsOn(t: Thing, list: ResearchSuggestion[]) {
  if (list.length) t.header.suggestions = list;
  else delete t.header.suggestions;
}

/** A run's leads as suggestions: a run of the whole brief replaces them, a
 * follow-up adds to them. Never what's already been asked. */
export async function saveSuggestions(id: string, leads: Omit<ResearchSuggestion, "id">[], mode: "replace" | "add"): Promise<void> {
  const store = await vault();
  await store.update(
    id,
    (t) => {
      const asked = followupsOf(t).map((f) => f.ask);
      setSuggestionsOn(t, mergeSuggestions(mode === "add" ? suggestionsOf(t) : [], leads, asked));
      return t;
    },
    { touch: false }
  );
}

/** The writer removed a suggestion. */
export async function dismissSuggestion(id: string, suggestion: string): Promise<Research | null> {
  const store = await vault();
  if (!(await liveResearch(store, id))) return null;
  const t = await store.update(
    id,
    (t) => {
      setSuggestionsOn(t, suggestionsOf(t).filter((s) => s.id !== suggestion));
      return t;
    },
    { touch: false }
  );
  return t ? toResearch(t) : null;
}
