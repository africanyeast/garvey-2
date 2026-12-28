"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ChevronRight, CornerDownRight, Loader2, Pin, Play, Square, X } from "lucide-react";
import { useWritingOS, type NoteScope, type ResearchPatch } from "@/app/lib/writing-os/context";
import { useAllMentionTargets } from "@/app/lib/writing-os/useAllMentionTargets";
import { useNoteEditor } from "@/app/lib/writing-os/useNoteEditor";
import { documentPlainText } from "@/app/lib/writing-os/blockText";
import type { MentionTarget, ResolvedTag } from "@/app/lib/writing-os/mentions";
import type { Research, ResearchInsertion, ResearchProgress, ResearchStatus, ResearchSuggestion } from "@/app/lib/writing-os/types";
import type { DraftPartialBlock } from "@/app/lib/writing-os/schema";
import { BlockNoteDocument } from "@/app/components/draft/BlockNoteDocument";
import { NoteMoreMenu } from "@/app/components/shared/NoteMoreMenu";
import { capitalize } from "@/app/components/shared/NoteRow";
import { NoteTag } from "@/app/components/shared/NoteTag";
import { TagPicker } from "@/app/components/shared/TagPicker";
import { IntentComposer } from "@/app/components/shared/IntentComposer";
import { flashBlock } from "@/app/lib/writing-os/flashBlock";
import { sourcesSpan } from "@/app/lib/writing-os/researchSources";
import { SourceView } from "./SourceView";
import { PassageToNote } from "./PassageToNote";

// A research item opened (artifacts/RESEARCH_SPEC.md): its brief, written
// like a note, its tags, Run (Phase 2) with its live line and Stop, and its
// findings, each claim with source chips that open the source. A later
// run's write-up waits in a card above the findings to be taken or dropped.

/** A research item not saved yet is opened under a key of its own; it's
 * saved the first time something is written in it, so leaving an empty
 * one leaves nothing behind. */
const NEW_PREFIX = "new:";
let newCount = 0;
export const newResearchKey = () => `${NEW_PREFIX}${Date.now()}-${++newCount}`;
export const isNewResearchKey = (key: string) => key.startsWith(NEW_PREFIX);

/** The word before an item's time, on its row and when open. */
export const RESEARCH_STATUS_MARK: Record<ResearchStatus, string> = {
  idle: "not run",
  running: "running",
  done: "researched",
  stopped: "stopped",
  failed: "failed",
};

/** Every block id in a text, nested ones too. */
function blockIds(blocks: DraftPartialBlock[], into = new Set<string>()): Set<string> {
  for (const b of blocks as { id?: string; children?: DraftPartialBlock[] }[]) {
    if (b.id) into.add(b.id);
    if (b.children?.length) blockIds(b.children, into);
  }
  return into;
}

const hasText = (blocks: DraftPartialBlock[]) => documentPlainText(blocks).trim().length > 0;

/**
 * A research item, by id, or a new one by a `newResearchKey()` key, tagged
 * for `scope` (a section's page tags it with that section, as a note
 * written there would be). `onGone` is called when it's deleted.
 */
export function ResearchExpanded(props: { id: string; scope?: NoteScope; onGone?: () => void }) {
  // Keyed, so a new item's unsaved state never carries over to another.
  return <ResearchItem key={props.id} {...props} />;
}

function ResearchItem({ id, scope = { kind: "inbox" }, onGone }: { id: string; scope?: NoteScope; onGone?: () => void }) {
  const {
    research,
    enrichResearch,
    createResearch,
    linksForScope,
    patchResearch,
    deleteResearch,
    addResearchTag,
    removeResearchTag,
    runResearch,
    followUpResearch,
    noteFromResearch,
    dismissResearchSuggestion,
    stopResearch,
    settleResearchProposal,
    researchProgress,
  } = useWritingOS();
  const mentionTargets = useAllMentionTargets();
  const isNew = isNewResearchKey(id);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const realId = isNew ? createdId : id;

  // Before it's saved: the tags picked so far, and what was written while
  // the save was on its way (sent once it lands).
  const [pendingTags, setPendingTags] = useState<MentionTarget[]>([]);
  const creating = useRef(false);
  const queued = useRef<ResearchPatch>({});

  const save = useCallback(
    (patch: ResearchPatch) => {
      if (realId) return patchResearch(realId, patch);
      if (creating.current) {
        queued.current = { ...queued.current, ...patch };
        return;
      }
      if (!hasText(patch.brief ?? []) && !hasText(patch.body ?? [])) return;
      creating.current = true;
      queued.current = patch.body ? { body: patch.body } : {};
      void createResearch(scope, patch.brief ?? [], pendingTags).then((r) => {
        if (!r) {
          creating.current = false;
          return;
        }
        setCreatedId(r.id);
        const rest = queued.current;
        queued.current = {};
        if (Object.keys(rest).length) patchResearch(r.id, rest);
      });
    },
    [realId, patchResearch, createResearch, scope, pendingTags]
  );

  const saved = realId ? research.find((r) => r.id === realId) : undefined;
  // Deleted (here or elsewhere): nothing to show.
  if (realId && !saved) return null;

  const draft: Research = saved ?? {
    id,
    kind: "research",
    brief: [],
    body: [],
    time: "new",
    resolved: false,
    links: linksForScope(scope, pendingTags),
    status: "idle",
  };
  const item = enrichResearch(draft);
  const pendingIds = new Set(pendingTags.map((t) => `${t.kind}-${t.id}`));

  return (
    <div className="contents" data-expanded-research={realId ?? undefined}>
      <ResearchDetail
        id={id}
        item={item}
        autoFocus={isNew}
        onBriefChange={(brief) => save({ brief })}
        onBodyChange={(body) => save({ body })}
        onToggleResolved={saved ? () => patchResearch(saved.id, { resolved: !saved.resolved }) : undefined}
        onTogglePinned={saved ? () => patchResearch(saved.id, { pinned: !saved.pinned }) : undefined}
        onDelete={
          saved
            ? () => {
                deleteResearch(saved.id);
                onGone?.();
              }
            : undefined
        }
        mentionTargets={mentionTargets}
        onAddTag={(t) => (saved ? addResearchTag(saved.id, t) : setPendingTags((prev) => [...prev, t]))}
        onRemoveTag={(t) => {
          if (saved) return removeResearchTag(saved.id, t.kind, t.tagId);
          setPendingTags((prev) => prev.filter((p) => !(p.kind === t.kind && p.id === t.tagId)));
        }}
        canRemoveTag={(t) => !!saved || pendingIds.has(`${t.kind}-${t.tagId}`)}
        progress={saved ? researchProgress[saved.id] : undefined}
        onRun={saved ? (brief) => runResearch(saved.id, brief) : undefined}
        onStop={saved ? (followup) => stopResearch(saved.id, followup) : undefined}
        onFollowUp={saved ? (ask, suggestion) => followUpResearch(saved.id, ask, suggestion) : undefined}
        onDismissSuggestion={saved ? (s) => dismissResearchSuggestion(saved.id, s) : undefined}
        onNoteFromPassage={saved ? async (body) => !!(await noteFromResearch(saved.id, body)) : undefined}
        onSettleInserted={saved ? (followup, body) => patchResearch(saved.id, { ...(body ? { body } : {}), settle: followup }) : undefined}
        onSettleProposal={saved ? (accept) => settleResearchProposal(saved.id, accept) : undefined}
      />
    </div>
  );
}

function Label({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-baseline gap-[8px] mb-[6px]">
      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">{children}</span>
      {aside && <span className="text-xs text-[var(--text-muted)]">{aside}</span>}
    </div>
  );
}

/**
 * The opened research item, laid out like `NoteDetail` (time top right, ⋮
 * menu, the text edited in place, then its tags), with the findings under
 * it as a second text.
 */
function ResearchDetail({
  id,
  item,
  autoFocus,
  onBriefChange,
  onBodyChange,
  onToggleResolved,
  onTogglePinned,
  onDelete,
  mentionTargets,
  onAddTag,
  onRemoveTag,
  canRemoveTag,
  progress,
  onRun,
  onStop,
  onSettleProposal,
  onFollowUp,
  onDismissSuggestion,
  onSettleInserted,
  onNoteFromPassage,
}: {
  id: string;
  item: Research & { tags: ResolvedTag[] };
  autoFocus: boolean;
  onBriefChange: (blocks: DraftPartialBlock[]) => void;
  onBodyChange: (blocks: DraftPartialBlock[]) => void;
  onToggleResolved?: () => void;
  onTogglePinned?: () => void;
  onDelete?: () => void;
  mentionTargets: MentionTarget[];
  onAddTag: (t: MentionTarget) => void;
  onRemoveTag: (t: ResolvedTag) => void;
  canRemoveTag: (t: ResolvedTag) => boolean;
  /** Every run going: the brief's, or its side-by-side follow-ups. */
  progress?: ResearchProgress[];
  /** Unset until the item is saved. Resolves to why it couldn't start. */
  onRun?: (brief: DraftPartialBlock[]) => Promise<string | null>;
  /** One follow-up, by its id; with none, every run on the item. */
  onStop?: (followup?: string) => void;
  onSettleProposal?: (accept: boolean) => void;
  /** Unset until saved. Resolves to why it couldn't start. */
  onFollowUp?: (ask: string, suggestion?: string) => Promise<string | null>;
  onDismissSuggestion?: (suggestion: string) => void;
  /** Saves a passage of the findings (with the writer's words) as a note.
   * Unset until saved. Resolves true once it is. */
  onNoteFromPassage?: (body: DraftPartialBlock[]) => Promise<boolean>;
  /** One follow-up's additions: Keep (no body) or Undo (the findings
   * without its inserted blocks). */
  onSettleInserted?: (followup: string, body?: DraftPartialBlock[]) => void;
}) {
  const [openSource, setOpenSource] = useState<{ id: string; quote: string } | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const running = item.status === "running";
  // Follow-ups run side by side, each with its own line and Stop; a run of
  // the whole brief runs alone.
  const followupRuns = (progress ?? []).filter((p) => p.key);
  const briefRun = (progress ?? []).find((p) => !p.key);
  const followingUp = followupRuns.length > 0;
  const briefRunning = running && !followingUp;
  const run = async () => {
    if (!onRun) return;
    setRunError(null);
    setStarting(true);
    const error = await onRun(briefEditor.document as DraftPartialBlock[]);
    setStarting(false);
    if (error) setRunError(error);
  };
  // A citation chip, clicked: open its source at the passage.
  const onFindingsClick = (e: MouseEvent) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>("[data-source-chip]");
    if (!chip?.dataset.sourceChip) return;
    e.preventDefault();
    setOpenSource({ id: chip.dataset.sourceChip, quote: chip.dataset.quote ?? "" });
  };
  const briefEditor = useNoteEditor(`${id}:brief`, item.brief);
  const bodyEditor = useNoteEditor(`${id}:body`, item.body);
  useEffect(() => {
    if (autoFocus) briefEditor.focus();
  }, [autoFocus, briefEditor]);
  const editable = !item.resolved;
  const findingsRef = useRef<HTMLDivElement>(null);
  // Each follow-up's blocks still in the findings (some may have been
  // deleted by hand since), marked until kept or undone, one by one.
  const present = blockIds(item.body);
  const insertions = (item.inserted ?? [])
    .map((i) => ({ ...i, blocks: i.blocks.filter((b) => present.has(b)) }))
    .filter((i) => i.blocks.length > 0);
  const insertedIds = insertions.flatMap((i) => i.blocks);
  const undoInserted = (ins: ResearchInsertion) => {
    const ids = ins.blocks.filter((b) => bodyEditor.getBlock(b));
    if (!ids.length) return onSettleInserted?.(ins.id);
    bodyEditor.removeBlocks(ids);
    onSettleInserted?.(ins.id, bodyEditor.document as DraftPartialBlock[]);
  };
  // The "Sources" list at the foot of the findings, hidden until asked
  // for (decision 24): CSS keyed on its block ids, as the marks are.
  const [showSources, setShowSources] = useState(false);
  const span = sourcesSpan(item.body);
  const sourceIds = span ? (item.body.slice(span.heading, span.end) as { id?: string }[]).flatMap((b) => (b.id ? [b.id] : [])) : [];
  const sourceCount = span ? span.end - span.heading - 1 : 0;
  const showInserted = (ins: ResearchInsertion) => {
    if (ins.blocks[0]) flashBlock(() => findingsRef.current, { id: ins.blocks[0] });
  };
  // When a follow-up lands while this is open, go to what it added (once:
  // the ones already here when it opened are known).
  const seenInsertions = useRef<Set<string> | null>(null);
  const landed = insertions.map((i) => `${i.id}:${i.blocks[0]}`).join(",");
  useEffect(() => {
    const known = seenInsertions.current;
    seenInsertions.current = new Set(insertions.map((i) => i.id));
    if (!known) return;
    const fresh = insertions.filter((i) => !known.has(i.id)).pop();
    if (fresh?.blocks[0]) flashBlock(() => findingsRef.current, { id: fresh.blocks[0] });
  }, [landed]); // eslint-disable-line react-hooks/exhaustive-deps -- keyed on what landed

  return (
    <div className="wos-row relative w-full">
      {/* One quiet row: what this is on the left, when (and the menu) on the
       * right. The run's state isn't repeated here; the Run line under the
       * tags already says it. */}
      <div className="flex items-center gap-[8px] h-[24px] mb-[6px]">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">Brief</span>
        <span className="flex-1" />
        <span className="flex items-center gap-[4px] text-xs tabular-nums text-[var(--text-muted)]">
          {item.pinned && <Pin size={11} strokeWidth={2} aria-label="Pinned" />}
          {item.time === "new" ? "Not saved yet" : capitalize(item.time)}
        </span>
        {onDelete && (
          <NoteMoreMenu
            noun="research"
            onDelete={onDelete}
            resolved={item.resolved}
            onToggleResolved={onToggleResolved}
            pinned={item.pinned}
            onTogglePinned={onTogglePinned}
            reveal={false}
          />
        )}
      </div>
      <div>
        <div className={`font-sans text-[17px] font-normal w-full leading-[1.75] ${item.resolved ? "line-through opacity-50" : ""}`}>
          <BlockNoteDocument editor={briefEditor} onChange={() => onBriefChange(briefEditor.document)} editable={editable} sideMenu slashMenu commentable={false} />
        </div>
        {!hasText(item.brief) && (
          <div className="mt-[2px] text-xs leading-[1.5] text-[var(--text-muted)]">What to look into, why, and what to watch for. The first line is its title.</div>
        )}
        <div className="mt-[14px] flex flex-wrap items-center gap-x-[8px] gap-y-[6px]">
          {item.tags.map((t) => (
            <NoteTag
              key={`${t.kind}-${t.tagId}`}
              tag={t.text}
              kind={t.kind}
              href={t.href}
              onRemove={editable && canRemoveTag(t) ? () => onRemoveTag(t) : undefined}
              size="md"
            />
          ))}
          {editable && <TagPicker mentionTargets={mentionTargets} onAdd={onAddTag} />}
        </div>

        {!!item.followups?.length && (
          <ul className="mt-[12px] mb-0 p-0 list-none flex flex-col gap-[4px]">
            {item.followups.map((f, i) => {
              const now = !!f.id && followupRuns.some((p) => p.key === f.id);
              const ended = f.outcome === "stopped" ? "stopped" : f.outcome === "failed" ? "failed" : null;
              return (
                <li key={`${f.at}-${i}`} className="flex items-baseline gap-[6px] text-[13px] leading-[1.5] text-[var(--text-secondary)]">
                  <CornerDownRight size={12} strokeWidth={1.8} className="shrink-0 translate-y-[1px] text-[var(--text-muted)]" />
                  <span className="min-w-0">{f.ask}</span>
                  <span className="shrink-0 text-xs text-[var(--text-muted)]" title={ended ? f.error : undefined}>
                    {now ? "· researching" : ended ? `· ${ended}` : `· ${shortDate(f.at)}`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        <RunBar
          item={item}
          running={briefRunning}
          starting={starting}
          progress={briefRun}
          error={runError}
          canRun={!!onRun && hasText(item.brief) && editable && !running}
          onRun={() => void run()}
          onStop={onStop ? () => onStop() : undefined}
        />


        {item.proposal && onSettleProposal && (
          <ProposalCard id={id} blocks={item.proposal} onSettle={onSettleProposal} onFindingsClick={onFindingsClick} />
        )}

        <div ref={findingsRef} data-research-findings={id} className="mt-[20px] pt-[18px] border-t border-t-[var(--border-default)]">
          {insertions.length > 0 && (
            <>
              {/* The marks are CSS keyed on block ids, never classes written
               * into the editor's DOM, which ProseMirror owns. */}
              <style>{`${insertedIds
                .map((b) => `[data-research-findings="${CSS.escape(id)}"] .bn-block-outer[data-id="${CSS.escape(b)}"]`)
                .join(",\n")} { background: var(--fill-highlight-subtle); box-shadow: inset 2px 0 0 var(--fill-highlight-rail); border-radius: 2px; }`}</style>
              <div className="flex flex-col gap-[6px] mb-[12px]">
                {insertions.map((ins) => (
                  <div key={ins.id} className="flex items-center gap-[8px] rounded-[8px] bg-[var(--surface-sunken)] px-[12px] py-[8px]">
                    <span className="min-w-0 flex-1 text-xs leading-[1.5] text-[var(--text-secondary)]">
                      Added for <span className="text-[var(--text-primary)]">“{ins.ask}”</span>
                    </span>
                    <button type="button" onClick={() => showInserted(ins)} className={`${btn} text-[var(--text-secondary)] bg-transparent hover:text-[var(--text-primary)]`}>
                      Show
                    </button>
                    {editable && (
                      <>
                        <button
                          type="button"
                          onClick={() => undoInserted(ins)}
                          disabled={running}
                          title={running ? "Wait for the follow-ups to finish" : undefined}
                          className={`${btn} text-[var(--text-secondary)] bg-transparent hover:text-[var(--text-primary)]`}
                        >
                          Undo
                        </button>
                        <button type="button" onClick={() => onSettleInserted?.(ins.id)} className={`${btn} text-[var(--text-inverse)] bg-[var(--surface-inverse)]`}>
                          Keep
                        </button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
          {!showSources && sourceIds.length > 0 && (
            <style>{`${sourceIds
              .map((b) => `[data-research-findings="${CSS.escape(id)}"] .bn-block-outer[data-id="${CSS.escape(b)}"]`)
              .join(",\n")} { display: none; }`}</style>
          )}
          <Label aside={item.status === "idle" ? "Not run yet. Run the brief, or write findings here by hand." : undefined}>Findings</Label>
          <div className={`font-sans text-[16px] font-normal w-full leading-[1.75] ${item.resolved ? "opacity-50" : ""}`} onClick={onFindingsClick}>
            <BlockNoteDocument editor={bodyEditor} onChange={() => onBodyChange(bodyEditor.document)} editable={editable && !running} sideMenu slashMenu commentable={false} />
          </div>
          {sourceCount > 0 && (
            <button
              type="button"
              onClick={() => setShowSources((v) => !v)}
              aria-expanded={showSources}
              className="mt-[10px] inline-flex items-center gap-[4px] p-0 border-none bg-transparent cursor-pointer text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <ChevronRight size={12} strokeWidth={2} className={`transition-transform ${showSources ? "rotate-90" : ""}`} />
              {showSources ? "Hide sources" : `Sources · ${sourceCount}`}
            </button>
          )}
        </div>
        {!!item.suggestions?.length && editable && onFollowUp && (
          <Suggestions
            items={item.suggestions}
            disabled={briefRunning ? "Wait for the run to finish" : followupRuns.length >= MAX_FOLLOWUPS ? `${MAX_FOLLOWUPS} follow-ups are running. Wait for one to finish` : null}
            onExplore={(s) => onFollowUp(s.ask, s.id)}
            onDismiss={onDismissSuggestion}
          />
        )}
        {/* Under the findings: each follow-up going, side by side, with its
         * own Stop; then the box to ask another. */}
        {followupRuns.map((p) => (
          <LiveLine key={p.key} item={item} progress={p} label={p.followup} onStop={onStop ? () => onStop(p.key) : undefined} className="mt-[16px]" />
        ))}
        {onFollowUp && !briefRunning && editable && hasText(item.body) && <FollowUpBox onSend={onFollowUp} />}
        {onNoteFromPassage && <PassageToNote editor={bodyEditor} containerRef={findingsRef} onSave={onNoteFromPassage} />}
        {openSource && <SourceView sourceId={openSource.id} quote={openSource.quote} onClose={() => setOpenSource(null)} />}
      </div>
    </div>
  );
}

/** Follow-ups one item may have going at once (lib/plugins/research). */
const MAX_FOLLOWUPS = 3;

const btn = "inline-flex items-center gap-[5px] text-xs font-semibold border-none rounded-full py-[5px] px-[12px] cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-default";

const kTokens = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What the last run did, in one line. */
function runSummary(item: Research): string {
  const parts: string[] = [];
  if (item.findings) parts.push(plural(item.findings, "finding"));
  if (item.run) {
    parts.push(plural(item.run.searches, "search", "searches"), plural(item.run.reads, "page"), `${kTokens(item.run.tokens)} tokens`);
  }
  return parts.join(" · ");
}

/**
 * Run, under the brief: the button, then, while it runs, the live line
 * ("Searching: … · 9 findings") with Stop; after, what the run did, or
 * why it stopped or failed.
 */
function RunBar({
  item,
  running,
  starting,
  progress,
  error,
  canRun,
  onRun,
  onStop,
}: {
  item: Research;
  running: boolean;
  starting: boolean;
  progress?: ResearchProgress;
  error: string | null;
  canRun: boolean;
  onRun: () => void;
  onStop?: () => void;
}) {
  if (running) return <LiveLine item={item} progress={progress} onStop={onStop} className="mt-[18px]" />;

  const ran = item.status !== "idle";
  const summary = runSummary(item);
  const note = runNote(item);
  return (
    <div className="mt-[18px]">
      <div className="flex items-center gap-[10px] min-w-0">
        <button
          type="button"
          onClick={onRun}
          disabled={!canRun || starting}
          title={canRun ? "Search the web for what the brief asks, and write up what sources say" : "Write a brief first"}
          className={`${btn} text-[var(--text-inverse)] bg-[var(--surface-inverse)]`}
        >
          {starting ? <Loader2 size={11} className="animate-spin" /> : <Play size={10} strokeWidth={2.5} fill="currentColor" />}
          {ran ? "Run again" : "Run"}
        </button>
        {summary && <span className="min-w-0 truncate text-xs tabular-nums text-[var(--text-muted)]">{summary}</span>}
      </div>
      {(error || note) && <div className="mt-[8px] text-xs leading-[1.5] text-[var(--text-secondary)]">{error ?? note}</div>}
    </div>
  );
}

/** Why the last run stopped or failed, in a line; empty if it didn't. */
function runNote(item: Research): string {
  return item.status === "stopped"
    ? `Stopped. ${item.findings ? "What it found is kept; Run again continues from it." : "Nothing was recorded."}`
    : item.status === "failed"
      ? `Failed: ${item.error ?? "the run didn't finish."}${item.findings ? " What it found is kept." : ""}`
      : "";
}

/** A run going: what it's doing ("Searching: … · 9 findings"), and Stop.
 * Shown where the run was asked for: under the brief for Run, under the
 * findings for a follow-up. */
function LiveLine({
  item,
  progress,
  label,
  onStop,
  className = "",
}: {
  item: Research;
  progress?: ResearchProgress;
  /** The follow-up's question, over its line. */
  label?: string;
  onStop?: () => void;
  className?: string;
}) {
  {
    const activity = progress?.activity ?? "Starting";
    const found = progress?.findings ?? (label ? 0 : (item.findings ?? 0));
    return (
      <div className={`flex items-center gap-[10px] min-w-0 ${className}`}>
        <Loader2 size={14} className="shrink-0 animate-spin text-[var(--text-muted)]" />
        <div className="min-w-0 flex-1 text-[13px] text-[var(--text-secondary)] truncate" title={label ? `${label}\n${activity}` : activity}>
          {label && <div className="truncate text-xs text-[var(--text-primary)]">{label}</div>}
          {activity}
          <span className="text-[var(--text-muted)]"> · {plural(found, "finding")}</span>
          {progress?.tokens ? <span className="text-[var(--text-muted)]"> · {kTokens(progress.tokens)} tokens</span> : null}
        </div>
        {onStop && (
          <button type="button" onClick={onStop} className={`${btn} text-[var(--text-secondary)] bg-[var(--surface-chip)] hover:text-[var(--text-primary)]`}>
            <Square size={10} strokeWidth={2.5} fill="currentColor" />
            Stop
          </button>
        )}
      </div>
    );
  }
}

/**
 * A later run's write-up (decision 11): shown here, never put over the
 * findings until the writer says so.
 */
function ProposalCard({
  id,
  blocks,
  onSettle,
  onFindingsClick,
}: {
  id: string;
  blocks: DraftPartialBlock[];
  onSettle: (accept: boolean) => void;
  onFindingsClick: (e: MouseEvent) => void;
}) {
  const editor = useNoteEditor(`${id}:proposal:${JSON.stringify(blocks).length}`, blocks);
  return (
    <div className="mt-[16px] rounded-[10px] border border-[var(--border-default)] bg-[var(--surface-sunken)] px-[14px] pt-[10px] pb-[10px]">
      <div className="text-xs font-semibold text-[var(--text-secondary)] mb-[4px]">New findings from the last run</div>
      <div className="font-sans text-[15px] leading-[1.7] max-h-[360px] overflow-y-auto" onClick={onFindingsClick}>
        <BlockNoteDocument editor={editor} editable={false} commentable={false} />
      </div>
      <div className="flex items-center justify-end gap-[6px] mt-[8px]">
        <button type="button" onClick={() => onSettle(false)} className={`${btn} text-[var(--text-secondary)] bg-transparent`}>
          Discard
        </button>
        <button type="button" onClick={() => onSettle(true)} title="Your current findings are replaced" className={`${btn} text-[var(--text-inverse)] bg-[var(--surface-inverse)]`}>
          Replace findings
        </button>
      </div>
    </div>
  );
}

const shortDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

/**
 * Threads the runs left underexplored (decision 23), under the findings:
 * clicking one explores it as a follow-up; × removes it.
 */
function Suggestions({
  items,
  disabled,
  onExplore,
  onDismiss,
}: {
  items: ResearchSuggestion[];
  /** Why none can be explored right now, or null. */
  disabled: string | null;
  onExplore: (s: ResearchSuggestion) => Promise<string | null>;
  onDismiss?: (id: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  // Each starts on its own: clicking one doesn't hold up the others.
  const [starting, setStarting] = useState<Set<string>>(new Set());
  return (
    <div className="mt-[20px]">
      <Label>Worth exploring</Label>
      <ul className="m-0 p-0 list-none flex flex-col gap-[6px]">
        {items.map((s) => (
          <li key={s.id} className="group flex items-start gap-[6px] rounded-[8px] bg-[var(--surface-sunken)] pl-[12px] pr-[6px] py-[8px]">
            <button
              type="button"
              disabled={!!disabled || starting.has(s.id)}
              title={disabled ?? "Look into this as a follow-up"}
              onClick={async () => {
                setError(null);
                setStarting((prev) => new Set(prev).add(s.id));
                const why = await onExplore(s);
                setStarting((prev) => {
                  const next = new Set(prev);
                  next.delete(s.id);
                  return next;
                });
                if (why) setError(why);
              }}
              className="min-w-0 flex-1 text-left p-0 border-none bg-transparent cursor-pointer disabled:cursor-default"
            >
              <span className="flex items-baseline gap-[6px] text-[13px] leading-[1.5] text-[var(--text-primary)]">
                {starting.has(s.id) ? (
                  <Loader2 size={12} className="shrink-0 animate-spin text-[var(--text-muted)]" />
                ) : (
                  <CornerDownRight size={12} strokeWidth={1.8} className="shrink-0 translate-y-[1px] text-[var(--text-muted)]" />
                )}
                <span className="min-w-0">{s.ask}</span>
              </span>
              {s.why && <span className="block pl-[18px] text-xs leading-[1.5] text-[var(--text-muted)]">{s.why}</span>}
            </button>
            {onDismiss && (
              <button
                type="button"
                onClick={() => onDismiss(s.id)}
                aria-label="Remove suggestion"
                title="Remove"
                className="shrink-0 inline-flex items-center justify-center w-[22px] h-[22px] p-0 border-none rounded-full bg-transparent cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-chip)]"
              >
                <X size={12} strokeWidth={2} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <div className="mt-[6px] text-xs leading-[1.5] text-[var(--text-secondary)]">{error}</div>}
    </div>
  );
}

/**
 * Under the findings, once there are some (Phase 3): one more question, looked
 * into on its own, with what it finds added to the findings where it fits.
 * The note composer's box, without tags or files.
 */
function FollowUpBox({ onSend }: { onSend: (ask: string) => Promise<string | null> }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    const ask = text.trim();
    if (!ask || sending) return;
    setSending(true);
    setError(null);
    const why = await onSend(ask);
    setSending(false);
    if (why) setError(why);
    else setText("");
  };
  return (
    <div className="mt-[20px]">
      <IntentComposer
        value={text}
        onChange={setText}
        onSubmit={() => void send()}
        placeholder="Ask a follow-up: what else to look into"
        submitLabel="Follow up"
        disabled={sending}
      />
      {error && <div className="mt-[6px] text-xs leading-[1.5] text-[var(--text-secondary)]">{error}</div>}
    </div>
  );
}
