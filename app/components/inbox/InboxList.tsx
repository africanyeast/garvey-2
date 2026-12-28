"use client";

import { useState } from "react";
import { useWritingOS } from "@/app/lib/writing-os/context";
import { useAllMentionTargets } from "@/app/lib/writing-os/useAllMentionTargets";
import { NoteRow } from "@/app/components/shared/NoteRow";
import { Tabs } from "@/app/components/shared/Tabs";
import { NoteComposer } from "@/app/components/shared/NoteComposer";
import { Download } from "lucide-react";
import { ExportBar, MergeBar, rowPick, useMergePicker, useMergeToast, useReportShown } from "@/app/components/shared/MergePicker";
import { downloadMarkdown, notesToMarkdown } from "@/app/lib/writing-os/exportNotes";

export function InboxList() {
  const {
    feedDesc,
    openExpanded,
    toggleNoteResolved,
    removeNoteTag,
    deleteNote,
    setNoteAttachmentTranscription,
    mergeNotes,
    unmergeNote,
  } = useWritingOS();
  // The Inbox is for notes only; research lives in a document's panel.
  // Picking notes to merge (MERGE_SPEC.md): the bar takes the composer's
  // place, and the merged note opens.
  const picker = useMergePicker();
  const toast = useMergeToast(unmergeNote);
  const merge = async (ids: string[]) => {
    const note = await mergeNotes(ids);
    openExpanded("note", note.id);
    toast.show(note.id, ids.length);
  };

  // The Inbox isn't scoped to one project, so "@" here searches projects,
  // sections and blocks across all of them.
  const mentionTargets = useAllMentionTargets();
  const [tab, setTab] = useState<"untagged" | "all">("untagged");
  const untagged = feedDesc.filter((n) => n.tags.length === 0);
  const shown = tab === "all" ? feedDesc : untagged;
  // "Select all" in the merge bar picks the notes shown.
  useReportShown(picker, shown.map((n) => n.id));
  // Export as markdown (for handing to an LLM): every note shown starts picked.
  const exportNotes = (ids: string[]) => {
    const picked = ids.map((id) => feedDesc.find((n) => n.id === id)).filter((n) => n !== undefined);
    downloadMarkdown(`inbox-notes-${new Date().toISOString().slice(0, 10)}.md`, notesToMarkdown(picked, { title: "Inbox notes" }));
  };

  return (
    <div className="max-w-[900px] my-[0] mx-[auto] pt-[44px] px-[48px] pb-[0] flex flex-col h-[100%]">
      <div className="mb-[8px] shrink-0 flex items-center gap-[12px]">
        <h1 className={`flex-1 font-sans text-3xl font-semibold leading-tight text-[var(--text-primary)] mt-[0] mx-[0] mb-[6px]`}>Inbox</h1>
        {!picker.active && shown.length > 0 && (
          <button
            type="button"
            onClick={picker.startExport}
            title="Export notes as markdown"
            className="inline-flex items-center gap-[6px] h-[30px] px-[10px] rounded-[6px] bg-transparent border-none text-xs font-medium text-[var(--text-secondary)] cursor-pointer hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <Download size={14} strokeWidth={1.8} />
            Export
          </button>
        )}
      </div>

      <Tabs
        tabs={[
          { key: "untagged", label: "Untagged", count: untagged.length },
          { key: "all", label: "All", count: feedDesc.length },
        ]}
        value={tab}
        onChange={setTab}
      />

      <div className="flex-1 overflow-y-auto overscroll-contain pt-[12px] flex flex-col divide-y divide-[var(--border-default)]">
        {shown.length === 0 && (
          <div className="text-sm text-[var(--text-muted)] text-center py-[26px]">{tab === "untagged" ? "No untagged notes" : "No notes yet"}</div>
        )}
        {shown.map((item) => (
          <NoteRow
            key={item.id}
            blocks={item.body}
            tags={item.tags}
            time={item.time}
            resolved={item.resolved}
            attachments={item.attachments}
            onOpen={() => openExpanded("note", item.id)}
            onToggleResolved={() => toggleNoteResolved(item.id)}
            onRemoveTag={(t) => removeNoteTag(item.id, t.kind, t.tagId)}
            onDelete={() => deleteNote(item.id)}
            onSetTranscription={(url, t) => setNoteAttachmentTranscription(item.id, url, t)}
            onMerge={() => picker.start(item.id)}
            pick={rowPick(picker, item.id)}
          />
        ))}
      </div>

      <div className="pt-[14px] px-[0] pb-[24px] shrink-0">
        {picker.active && picker.mode === "export" ? (
          <ExportBar picker={picker} onExport={exportNotes} />
        ) : picker.active ? (
          <MergeBar picker={picker} onMerge={merge} />
        ) : (
          <NoteComposer scope={{ kind: "inbox" }} mentionTargets={mentionTargets} />
        )}
      </div>
      {toast.element}
    </div>
  );
}
