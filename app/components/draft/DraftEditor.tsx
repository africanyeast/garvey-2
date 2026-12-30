"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Can, ChevronRight, ClipboardCopy, Copy, CopyPlus, Download, EllipsisVertical, Eye, FileOutput, FileText, History, Keyboard, Maximize2, Pencil, StickyNotes } from "lucide-react";
import { useWritingOS } from "@/app/lib/writing-os/context";
import { useDraftEditor } from "@/app/lib/writing-os/editor-context";
import { blockPlainText } from "@/app/lib/writing-os/blockText";
import { useSectionPage } from "@/app/lib/writing-os/sectionPage";
import { DraftDocument } from "@/app/components/draft/DraftDocument";
import { formatRelativeClient } from "@/app/lib/writing-os/time";
import { Toast } from "@/app/components/shared/Toast";
import { MenuFlyoutRow, MenuRow } from "@/app/components/shared/MenuRow";
import { DropdownMenu } from "@/app/components/shared/DropdownMenu";
import { ConfirmDialog } from "@/app/components/shared/ConfirmDialog";
import { VersionHistory } from "@/app/components/draft/VersionHistory";
import { useDocActions } from "@/app/lib/writing-os/useDocActions";

/** The draft header's icon buttons (Brief, notes & research, ⋮): one size,
 * one hover, darker while what they open is open. */
/** The ⋯ menu's width (its `w-[210px]`), to keep it on screen. */
const MENU_WIDTH = 210;

const headerIconButton = (active: boolean) =>
  `flex items-center justify-center w-[28px] h-[28px] border-none rounded-[6px] cursor-pointer transition-colors ${
    active
      ? "bg-[var(--surface-hover)] text-[var(--text-primary)]"
      : "bg-transparent text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
  }`;

export function DraftEditor({
  title,
  subtitle,
  updatedAt,
  onTitleChange,
  onSubtitleChange,
  onOpenBrief,
  onOpenShortcuts,
  brief,
  focused,
  onFocusedChange,
}: {
  title: string;
  subtitle: string;
  updatedAt?: string;
  onTitleChange: (text: string) => void;
  onSubtitleChange: (text: string) => void;
  onOpenBrief: () => void;
  onOpenShortcuts: () => void;
  /** The brief, for the export. */
  brief: string;
  /** Focus mode: only the text shows. */
  focused: boolean;
  onFocusedChange: (focused: boolean) => void;
}) {
  const { stop, setDocMode, docMode, panelMode, setPanelMode, openMenu, toggleMenu, closeMenu, activeProjectSlug } = useWritingOS();
  const { document: draftDoc, draft } = useDraftEditor();
  const { copyText, duplicate, trash, copyForLLM, downloadForLLM } = useDocActions({ title, subtitle, brief });
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  // The ⋯ menu opens to the right of its button, over the margin (or the
  // notes panel), not over the text — pinned in place, so it shuts when
  // the page scrolls rather than drifting off its button.
  const moreRef = useRef<HTMLButtonElement>(null);
  const menuOpen = openMenu === "docmenu";
  const [menuAt, setMenuAt] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    const r = menuOpen ? moreRef.current?.getBoundingClientRect() : undefined;
    setMenuAt(r ? { top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - MENU_WIDTH - 8)) } : null);
  }, [menuOpen]);
  useEffect(() => {
    if (!menuOpen) return;
    const onScroll = () => closeMenu();
    window.addEventListener("scroll", onScroll, true);
    return () => window.removeEventListener("scroll", onScroll, true);
  }, [menuOpen, closeMenu]);
  // On a section's page the header is a breadcrumb back to the writing;
  // the section's title is the page's heading, above its text
  // (`DraftDocument`).
  const { sectionId, openWriting } = useSectionPage();
  const section = sectionId ? draftDoc.find((b) => b.id === sectionId) : undefined;

  // Re-render every 30s so "2 min ago" keeps advancing without a refresh.
  const [, forceTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => forceTick((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  const [toast, setToast] = useState<string | null>(null);
  const showToast = (message: string) => {
    setToast(message);
    setTimeout(() => setToast((current) => (current === message ? null : current)), 1500);
  };

  const togglePreview = () => {
    setDocMode(docMode === "edit" ? "preview" : "edit");
  };


  // ⌃F focus, ⌃P preview/edit, ⌃C copy, ⌃D duplicate — matches ShortcutsPanel. Control
  // specifically (not ⌘), so it doesn't collide with browser copy/print on
  // any platform's Cmd bindings.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "f") {
        e.preventDefault();
        onFocusedChange(!focused);
      } else if (key === "p") {
        e.preventDefault();
        togglePreview();
      } else if (key === "c") {
        e.preventDefault();
        copyText();
        showToast("Copied");
      } else if (key === "d") {
        e.preventDefault();
        duplicate();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const notesShown = panelMode !== "collapsed";
  /** A menu row's action, then the menu shuts. */
  const run = (fn: () => void) => () => {
    fn();
    closeMenu();
  };

  return (
    <>
      <div className="flex items-start flex-wrap justify-between gap-y-[14px] gap-x-[20px] mb-[30px]">
        <div className="flex items-start gap-[14px] min-w-[200px] flex-[1_1_260px]">
          {section ? (
            <nav className="min-w-[0] flex-1 flex items-center gap-[6px] pt-[4px] text-sm text-[var(--text-muted)]">
              <button
                onClick={openWriting}
                title="Back to the writing"
                className="min-w-[0] truncate bg-transparent border-none p-[0] cursor-pointer text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {title || "Untitled"}
              </button>
              <ChevronRight size={13} strokeWidth={1.8} className="shrink-0" />
              <span className="min-w-[0] truncate">{blockPlainText(section).trim() || "Untitled section"}</span>
            </nav>
          ) : (
          <div className="min-w-[0] flex-1">
            <div className="mb-[6px]">
              {/* Keyed by the text so a title the server set replaces whatever was typed into the DOM. */}
              <div
                key={title}
                contentEditable
                suppressContentEditableWarning
                data-placeholder="Untitled"
                onBlur={(e) => onTitleChange(e.currentTarget.textContent ?? "")}
                className="font-sans text-3xl font-semibold leading-tight w-[100%] border-none outline-none bg-transparent text-[var(--text-primary)] p-[0] m-[0] break-words"
              >
                {title}
              </div>
            </div>
            <div className="flex items-center flex-wrap gap-x-[8px]">
              <span className="min-w-[0]">
                <div
                  key={subtitle}
                  contentEditable
                  suppressContentEditableWarning
                  data-placeholder="Add a subtitle"
                  onBlur={(e) => onSubtitleChange(e.currentTarget.textContent ?? "")}
                  className="text-subtitle border-none outline-none bg-transparent p-[0] break-words"
                >
                  {subtitle}
                </div>
              </span>
              {updatedAt && !focused && (
                <>
                  <span className="text-[var(--text-muted)] text-sm select-none">•</span>
                  <span className="text-subtitle text-xs whitespace-nowrap">
                    {formatRelativeClient(updatedAt)}
                  </span>
                </>
              )}
            </div>
          </div>
          )}
        </div>
        {/* Focus, brief, the notes & research panel, and the menu: one row of
         * same-sized icon buttons, the panel's lit while it's open. */}
        <div className={`${focused ? "hidden" : "flex"} items-center gap-[2px] shrink-0 ml-[auto] relative`}>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => onFocusedChange(true)} title="Focus (⌃F)" aria-label="Focus" className={headerIconButton(false)}>
            <Maximize2 size={15} strokeWidth={1.7} />
          </button>
          <button onClick={onOpenBrief} title="Brief" aria-label="Brief" className={headerIconButton(false)}>
            <FileText size={16} strokeWidth={1.7} />
          </button>
          <button
            onClick={() => setPanelMode(panelMode === "collapsed" ? "docked" : "collapsed")}
            title={notesShown ? "Hide notes & research" : "Notes & research"}
            aria-label="Notes & research"
            aria-pressed={notesShown}
            className={headerIconButton(notesShown)}
          >
            <StickyNotes size={16} strokeWidth={1.7} />
          </button>
          <button
            onClick={(e) => {
              stop(e);
              toggleMenu("docmenu");
            }}
            title="More"
            aria-label="More"
            ref={moreRef}
            className={headerIconButton(menuOpen)}
          >
            <EllipsisVertical size={16} strokeWidth={1.7} />
          </button>
          {/* One flat list; Export's options fly out on hover.
           * Move to trash comes last. */}
          {menuOpen && menuAt && (
            <DropdownMenu at={menuAt} className="w-[210px]">
              <MenuRow
                icon={docMode === "edit" ? Eye : Pencil}
                label={docMode === "edit" ? "Preview" : "Edit"}
                shortcut="Ctrl+P"
                onClick={run(togglePreview)}
              />
              <MenuRow icon={CopyPlus} label="Duplicate" shortcut="Ctrl+D" onClick={run(duplicate)} />
              <MenuRow icon={History} label="Version history" onClick={run(() => setHistoryOpen(true))} />
              <MenuRow
                icon={Copy}
                label={section ? "Copy section" : "Copy"}
                shortcut="Ctrl+C"
                onClick={run(() => {
                  copyText();
                  showToast("Copied");
                })}
              />
              <MenuFlyoutRow icon={FileOutput} label="Export">
                {/* The whole writing for an LLM: brief, draft, notes and
                 * open comments (`exportDocument.ts`). */}
                <MenuRow
                  icon={ClipboardCopy}
                  label="Copy as markdown"
                  onClick={run(() => {
                    if (copyForLLM()) showToast("Copied with brief & notes");
                  })}
                />
                <MenuRow icon={Download} label="Download markdown" onClick={run(downloadForLLM)} />
              </MenuFlyoutRow>
              <MenuRow icon={Keyboard} label="Shortcuts" onClick={run(onOpenShortcuts)} />
              <MenuRow icon={Can} label="Move to trash" onClick={run(() => setDeleteConfirmOpen(true))} />
            </DropdownMenu>
          )}
        </div>
      </div>

      <DraftDocument />
      <Toast message={toast} />
      {historyOpen && activeProjectSlug && (
        <VersionHistory
          slug={activeProjectSlug}
          onClose={() => setHistoryOpen(false)}
          onRestore={(blocks, at) => {
            draft.restore(blocks, at);
            if (sectionId && !draft.hasSection(sectionId)) openWriting();
            setHistoryOpen(false);
            showToast("Version restored");
          }}
        />
      )}
      {deleteConfirmOpen && (
        <ConfirmDialog
          title="Move to trash?"
          message={`"${title || "Untitled"}" will be moved to trash. You can restore it later.`}
          confirmLabel="Move to trash"
          onConfirm={() => {
            trash();
            setDeleteConfirmOpen(false);
          }}
          onCancel={() => setDeleteConfirmOpen(false)}
        />
      )}
    </>
  );
}