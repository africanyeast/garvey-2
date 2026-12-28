"use client";

import type {
  Attachment,
  AttachmentTranscription,
} from "@/app/lib/writing-os/types";
import type { DraftPartialBlock } from "@/app/lib/writing-os/schema";
import type { ResolvedTag } from "@/app/lib/writing-os/mentions";
import { Pin } from "lucide-react";
import { AttachmentList } from "@/app/components/shared/AttachmentPreview";
import { CheckSquare } from "@/app/components/shared/CheckSquare";
import { NoteTag } from "@/app/components/shared/NoteTag";
import { NoteMoreMenu } from "@/app/components/shared/NoteMoreMenu";
import { BlockTextPreview } from "@/app/components/shared/BlockTextPreview";
import { documentPlainText } from "@/app/lib/writing-os/blockText";
import { PickMark } from "@/app/components/shared/MergePicker";

interface NoteRowProps {
  blocks: DraftPartialBlock[];
  tags: ResolvedTag[];
  time: string;
  resolved: boolean;
  attachments?: Attachment[];
  onOpen: () => void;
  /** Leave the project chip off — for a list already scoped to one project, where it only repeats itself. The expanded note still shows it. */
  hideProjectTag?: boolean;
  onToggleResolved: () => void;
  /** Shows a pin beside the time. */
  pinned?: boolean;
  /** When present, the ⋮ menu offers Pin / Unpin. */
  onTogglePinned?: () => void;
  onRemoveTag: (tag: ResolvedTag) => void;
  onDelete: () => void;
  /** When present, clicking a tag calls this (e.g. to filter a list by it)
   * instead of following the tag's link. */
  onSelectTag?: (tag: ResolvedTag) => void;
  /** The tag a list is currently filtered by, shown as selected. */
  selectedTag?: { kind: ResolvedTag["kind"]; tagId: string } | null;
  /** When present, an image opened straight from this row (without first
   * expanding into the full note) still docks the transcription panel
   * beside its lightbox — a click on the thumbnail stops here rather than
   * reaching the row's own `onOpen`, so this can't just be `NoteDetail`'s
   * responsibility alone. */
  onSetTranscription?: (
    attachmentUrl: string,
    transcription: AttachmentTranscription | null,
  ) => void;
  /** What the row is called in its menu (a research item's is "research"). */
  noun?: string;
  /** A quiet word before the time (a research item's "not run"). */
  mark?: string;
  /** Shown when the text is empty. */
  placeholder?: string;
  /** When present, the ⋮ menu offers "Merge with…" (MERGE_SPEC.md). */
  onMerge?: () => void;
  /** While picking notes to merge: a click picks or un-picks the row, which
   * shows its place in the merge (or an empty box) instead of its close
   * box, and has no menu. */
  pick?: { order: number | null; check?: boolean; onToggle: () => void };
}

/**
 * One entry in a flat, newest-first list of notes or inbox items — the two
 * are the same idea (freeform captured text, optionally tagged, optionally
 * carrying attachments) and share this single row: a resolve toggle, the
 * text, any attachments, then one quiet meta line — when, then where it's
 * filed (its tags) — so every row reads text first, context second. The
 * row-level action is a quiet "more" (⋮), top-right, rather than a trash
 * can — resolve/tag/delete are all things you might do to a note, and a
 * bare trash can overclaims. Consecutive rows are separated by a single
 * divider — see the `divide-y` wrapper on the lists that render this.
 */
export function NoteRow({
  blocks,
  tags,
  time,
  resolved,
  attachments,
  onOpen,
  hideProjectTag = false,
  onToggleResolved,
  pinned = false,
  onTogglePinned,
  onRemoveTag,
  onDelete,
  onSelectTag,
  selectedTag,
  onSetTranscription,
  noun,
  mark,
  placeholder,
  onMerge,
  pick,
}: NoteRowProps) {
  const shownTags = tags.filter((t) => !(hideProjectTag && t.kind === "project"));
  return (
    <div
      onClick={pick ? pick.onToggle : onOpen}
      aria-pressed={pick ? pick.order !== null : undefined}
      className="wos-row relative py-[10px] pr-[28px] cursor-pointer"
    >
      {!pick && (
        <NoteMoreMenu onDelete={onDelete} pinned={pinned} onTogglePinned={onTogglePinned} onMerge={onMerge} noun={noun} className="absolute top-[8px] right-[0]" />
      )}
      <NoteTime time={time} pinned={pinned} mark={mark} />
      <div className="flex items-start gap-[10px]">
        {pick ? (
          <PickMark order={pick.order} check={pick.check} className="mt-[4px]" />
        ) : (
          <CheckSquare
            checked={resolved}
            onToggle={onToggleResolved}
            title={resolved ? "Mark unresolved" : "Resolve"}
            className="mt-[4px]"
          />
        )}
        <div className="min-w-0 flex-1">
          <div
            className={`text-[14px] leading-[1.8] break-words line-clamp-3 ${
              resolved ? "text-[var(--text-muted)] line-through" : "text-[var(--text-primary)]"
            }`}
          >
            {placeholder && !documentPlainText(blocks).trim() ? (
              <span className="text-[var(--text-muted)]">{placeholder}</span>
            ) : (
              <BlockTextPreview blocks={blocks} />
            )}
          </div>
          <AttachmentList attachments={attachments} maxWidth={260} onSetTranscription={onSetTranscription} />
          {/* Tags live outside the `line-clamp-3` text — they're context, not
           * the note's own content, so a long note never truncates them. Each
           * is a chip with its kind's icon. */}
          {shownTags.length > 0 && (
            <div className="mt-[6px] flex flex-wrap items-center gap-x-[6px] gap-y-[4px]">
              {shownTags.map((t) => (
                <NoteTag
                  key={`${t.kind}-${t.tagId}`}
                  tag={t.text}
                  kind={t.kind}
                  href={t.href}
                  onSelect={onSelectTag && (() => onSelectTag(t))}
                  selected={!!selectedTag && selectedTag.kind === t.kind && selectedTag.tagId === t.tagId}
                  onRemove={resolved || pick ? undefined : () => onRemoveTag(t)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** A meta line reads as a sentence: its first word takes a capital
 * ("Not run · Yesterday", "Just now"), whichever word comes first. */
export const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** When a note was captured, top right ahead of the note itself — with a
 * pin before it when the note is pinned. Shared by NoteRow and NoteDetail so
 * the row and the opened note read the same. */
export function NoteTime({ time, pinned = false, mark }: { time: string; pinned?: boolean; mark?: string }) {
  const first = mark ? "mark" : "time";
  return (
    <div className="flex items-center justify-end gap-[4px] text-xs tabular-nums text-[var(--text-muted)] leading-[18px] mb-[2px]">
      {mark && <span>{first === "mark" ? capitalize(mark) : mark} ·</span>}
      {pinned && (
        <span title="Pinned" className="flex">
          <Pin size={11} strokeWidth={2} aria-label="Pinned" />
        </span>
      )}
      {first === "time" ? capitalize(time) : time}
    </div>
  );
}
