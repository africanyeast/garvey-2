"use client";

import { useWritingOS } from "@/app/lib/writing-os/context";
import { useDraftEditor } from "@/app/lib/writing-os/editor-context";
import { CommentsBody } from "@/app/components/shared/CommentsBody";
import { BlockEditor } from "@/app/components/draft/BlockEditor";
import { PlaceNotes } from "@/app/components/expand/PlaceNotes";
import type { DraftPartialBlock } from "@/app/lib/writing-os/schema";

const heading = "font-sans text-xs font-bold uppercase tracking-[0.08em] text-[var(--text-muted)] mb-[8px]";

/** A block, expanded: its text, its comments, and the notes tagged with it. */
export function BlockExpanded({ id }: { id: string }) {
  const { commentsData, replyDrafts, setReplyDraft, addReply, resolveComment } = useWritingOS();
  const { editor, syncDocument } = useDraftEditor();

  const b = editor.getBlock(id);
  if (!b) return null;

  const updateBlock = (content: DraftPartialBlock) => {
    editor.updateBlock(b.id, content);
    syncDocument();
  };

  return (
    <>
      <BlockEditor content={b} onChange={updateBlock} />

      <div className="mt-[32px] pt-[20px] border-t border-t-[var(--border-default)]">
        <div className={heading}>Comments</div>
        <CommentsBody
          comments={commentsData[b.id] || []}
          onResolve={(cid) => resolveComment(b.id, cid)}
          replyDraft={replyDrafts[b.id] || ""}
          onReplyChange={(v) => setReplyDraft(b.id, v)}
          onReplySubmit={() => addReply(b.id)}
        />
      </div>

      <PlaceNotes kind="block" id={b.id} />
    </>
  );
}
