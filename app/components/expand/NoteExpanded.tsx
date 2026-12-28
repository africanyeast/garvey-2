"use client";

import { useWritingOS } from "@/app/lib/writing-os/context";
import { useAllMentionTargets } from "@/app/lib/writing-os/useAllMentionTargets";
import { NoteDetail } from "@/app/components/shared/NoteDetail";

/** A note's expanded body — project note and inbox capture alike.
 * `onMerge`, where the note's list can pick notes (the notes panel), adds
 * "Merge with…" to its menu; a note made by merging always offers
 * "Unmerge" (MERGE_SPEC.md). */
export function NoteExpanded({ id, onMerge }: { id: string; onMerge?: () => void }) {
  const {
    notes,
    enrichNote,
    toggleNoteResolved,
    toggleNotePinned,
    removeNoteTag,
    addNoteTag,
    deleteNote,
    updateNoteBody,
    setNoteAttachmentTranscription,
    unmergeNote,
  } = useWritingOS();
  const mentionTargets = useAllMentionTargets();
  const raw = notes.find((x) => x.id === id);
  if (!raw) return null;
  const n = enrichNote(raw);

  // `contents`: a hook for search to find this note's editor (to go to a
  // block in it), with no box of its own in the layout.
  return (
    <div className="contents" data-expanded-note={n.id}>
      <NoteDetail
        id={n.id}
        blocks={n.body}
        tags={n.tags}
        time={n.time}
        resolved={n.resolved}
        attachments={n.attachments}
        onToggleResolved={() => toggleNoteResolved(n.id)}
        pinned={n.pinned}
        onTogglePinned={() => toggleNotePinned(n.id)}
        onMerge={onMerge}
        onUnmerge={n.merged ? () => unmergeNote(n.id).catch(() => {}) : undefined}
        onBlocksChange={(blocks) => updateNoteBody(n.id, blocks)}
        onSetAttachmentTranscription={(url, t) => setNoteAttachmentTranscription(n.id, url, t)}
        onRemoveTag={(t) => removeNoteTag(n.id, t.kind, t.tagId)}
        onDelete={() => deleteNote(n.id)}
        mentionTargets={mentionTargets}
        onAddTag={(target) => addNoteTag(n.id, target)}
      />
    </div>
  );
}
