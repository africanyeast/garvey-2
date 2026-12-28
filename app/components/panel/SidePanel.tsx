"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, Download } from "lucide-react";
import { useWritingOS } from "@/app/lib/writing-os/context";
import { useDraftHost } from "@/app/lib/writing-os/editor-context";
import { useSectionPage } from "@/app/lib/writing-os/sectionPage";
import { blockPlainText } from "@/app/lib/writing-os/blockText";
import type { ResolvedTag } from "@/app/lib/writing-os/mentions";
import { PanelShell } from "@/app/components/panel/PanelShell";
import { AllNotesList, type NotesView } from "@/app/components/panel/AllNotesList";
import { NoteExpanded } from "@/app/components/expand/NoteExpanded";
import { PanelComposer, usePanelScope } from "@/app/components/panel/PanelComposer";
import { KindSwitch, type ListKind } from "@/app/components/shared/KindSwitch";
import { ResearchExpanded, isNewResearchKey } from "@/app/components/research/ResearchExpanded";
import { ResearchComposer } from "@/app/components/research/ResearchComposer";
import { ExportBar, MergeBar, useMergePicker, useMergeToast } from "@/app/components/shared/MergePicker";
import { downloadMarkdown, fileSlug, notesToMarkdown } from "@/app/lib/writing-os/exportNotes";
import { useProjectMentionTargets } from "@/app/lib/writing-os/useProjectMentionTargets";

/**
 * The right-hand "Notes & Research" panel shown next to the draft.
 * - Collapsed: not rendered at all — the main document takes the full width.
 *   Opened/closed via the "Notes" toggle in the document header.
 * - Docked (default when open): sits beside the main document, same width as
 *   every other right panel. The list scrolls on its own so the composer at
 *   the bottom always stays in view.
 * - Fullscreen: covers the whole app, sidebar included, with its content
 *   constrained to a centered 60% column instead of stretching edge to edge.
 * Shows AllNotesList (Open / Untagged / Closed tabs, filterable by tag),
 * of notes or of research (the "Notes  Research" switch, which is the
 * header's title; the tabs and the filter work the same on both,
 * RESEARCH_SPEC.md). On a section's page the
 * list starts filtered to that section, and a note written in the composer,
 * or a brief sent from the research composer, is tagged with it. Clicking an
 * item opens it in the panel itself, with a back button in the header
 * returning to the list.
 */
export function SidePanel() {
  const { panelMode, setPanelMode, notes, research, mergeNotes, unmergeNote, enrichNote, activeProject } = useWritingOS();
  const { document: draftDoc } = useDraftHost();
  const { sectionId } = useSectionPage();
  const section = sectionId ? draftDoc.find((b) => b.id === sectionId) : undefined;
  const sectionLabel = section ? blockPlainText(section).trim() || "Untitled section" : "";
  const sectionTag = (): ResolvedTag | null => (sectionId ? { kind: "section", tagId: sectionId, text: sectionLabel, href: "" } : null);
  const [kind, setKindState] = useState<ListKind>("note");
  // Picking notes to merge (MERGE_SPEC.md): the list becomes a picker and
  // the bar takes the composer's place. Research isn't merged.
  const picker = useMergePicker();
  const toast = useMergeToast(unmergeNote);
  const setKind = (next: ListKind) => {
    if (next !== "note") picker.cancel();
    setKindState(next);
  };
  const [open, setOpen] = useState<{ kind: ListKind; id: string } | null>(null);
  const mentionTargets = useProjectMentionTargets();
  const scope = usePanelScope(section ? { id: section.id, label: sectionLabel } : undefined);
  const [view, setView] = useState<NotesView>(() => ({ tab: "active", filter: sectionTag() }));
  // Moving to another page re-scopes the list to it.
  const [viewFor, setViewFor] = useState(sectionId);
  if (viewFor !== sectionId) {
    setViewFor(sectionId);
    setView({ tab: "active", filter: sectionTag() });
  }
  // A deleted note or research item can't stay open. A new research item
  // is open under a key of its own until it's written in (and after).
  const isLive = (o: { kind: ListKind; id: string }) =>
    o.kind === "note" ? notes.some((n) => n.id === o.id) : isNewResearchKey(o.id) || research.some((r) => r.id === o.id);
  const shownItem = open && isLive(open) ? open : null;
  const openId = shownItem?.id ?? null;

  // The list and an open note share one scroll container, so remember where
  // the list was when a note opens and put it back on the way out.
  const scrollRef = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);
  const openItem = (id: string) => {
    listScroll.current = scrollRef.current?.scrollTop ?? 0;
    setOpen({ kind, id });
  };
  // "Merge with…" on the open note goes back to the list, picking.
  const startMerge = (id: string) => {
    setOpen(null);
    picker.start(id);
  };
  const merge = async (ids: string[]) => {
    const note = await mergeNotes(ids);
    setOpen({ kind: "note", id: note.id });
    toast.show(note.id, ids.length);
  };

  // Export as markdown (for handing to an LLM): every note the list shows
  // starts picked; the file keeps the list's order and each note's tags.
  const exportNotes = (ids: string[]) => {
    const picked = ids.map((id) => notes.find((n) => n.id === id)).filter((n) => n !== undefined).map(enrichNote);
    const title = [activeProject, sectionLabel].filter(Boolean).join(" · ") || "Notes";
    downloadMarkdown(`${fileSlug(title)}-notes-${new Date().toISOString().slice(0, 10)}.md`, notesToMarkdown(picked, { title: `${title} — notes` }));
  };

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = openId ? 0 : listScroll.current;
  }, [openId]);

  if (panelMode === "collapsed") return toast.element;

  const isFullscreen = panelMode === "fullscreen";

  return (
    <>
    <PanelShell
      title={
        openId ? (
          <button
            onClick={() => setOpen(null)}
            className="flex items-center gap-[6px] bg-transparent border-none p-0 cursor-pointer text-[13px] font-bold text-[var(--text-primary)]"
          >
            <ArrowLeft size={14} strokeWidth={1.8} />
            {shownItem?.kind === "research" ? "Research" : "Note"}
          </button>
        ) : (
          <KindSwitch variant="header" value={kind} onChange={setKind} />
        )
      }
      mode={panelMode}
      onFullscreen={() => setPanelMode("fullscreen")}
      onRestore={() => setPanelMode("docked")}
      onClose={() => setPanelMode("collapsed")}
      closeTitle="Collapse panel"
      headerActions={
        !openId && kind === "note" && !picker.active && notes.length > 0 ? (
          <button
            onClick={() => picker.startExport()}
            title="Export notes as markdown"
            className="bg-transparent border-none text-[var(--text-muted)] cursor-pointer p-[6px] rounded-[6px] hover:bg-[var(--surface-hover)] flex items-center justify-center"
          >
            <Download size={15} strokeWidth={1.8} />
          </button>
        ) : undefined
      }
    >
      <div className={`h-full flex flex-col ${isFullscreen ? "max-w-[60%] w-full mx-auto" : ""}`}>
        {/* An open note has no composer below it, so it gets its own room
         * at the bottom rather than running into the panel's edge. */}
        <div ref={scrollRef} className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-[20px] ${openId ? "pt-[22px] pb-[64px]" : "pt-[8px] pb-[12px]"}`}>
          {shownItem?.kind === "note" ? (
            <NoteExpanded id={shownItem.id} onMerge={() => startMerge(shownItem.id)} />
          ) : shownItem?.kind === "research" ? (
            <ResearchExpanded id={shownItem.id} scope={scope} onGone={() => setOpen(null)} />
          ) : (
            <AllNotesList kind={kind} onOpen={openItem} view={view} onViewChange={setView} picker={kind === "note" ? picker : undefined} />
          )}
        </div>
        {!openId && (
          <div className="px-[20px] pb-[20px] shrink-0">
            {kind === "note" && picker.active && picker.mode === "export" ? (
              <ExportBar picker={picker} onExport={exportNotes} />
            ) : kind === "note" && picker.active ? (
              <MergeBar picker={picker} onMerge={merge} />
            ) : kind === "note" ? (
              <PanelComposer section={sectionId ? { id: sectionId, label: sectionLabel } : undefined} />
            ) : (
              <div className="border-t border-t-[var(--border-default)] pt-[14px] mt-[6px]">
                <ResearchComposer scope={scope} mentionTargets={mentionTargets} />
              </div>
            )}
          </div>
        )}
      </div>
    </PanelShell>
    {toast.element}
    </>
  );
}
