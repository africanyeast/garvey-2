"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Check, NotebookPen, X } from "lucide-react";
import type { DraftEditor, DraftPartialBlock } from "@/app/lib/writing-os/schema";
import { blockPlainText } from "@/app/lib/writing-os/blockText";
import { parseMarkdownToBlocks } from "@/app/lib/writing-os/parseMarkdown";
import { IntentComposer } from "@/app/components/shared/IntentComposer";

/** A copy of blocks without their ids, so the note's blocks get fresh ones
 * rather than sharing the findings'. */
function withoutIds(blocks: DraftPartialBlock[]): DraftPartialBlock[] {
  return blocks.map((b) => {
    const { id: _id, children, ...rest } = b as DraftPartialBlock & { id?: string; children?: DraftPartialBlock[] };
    return { ...rest, ...(children?.length ? { children: withoutIds(children) } : {}) } as DraftPartialBlock;
  });
}

const hasWords = (blocks: DraftPartialBlock[]) => blocks.some((b) => blockPlainText(b).trim());

/** What's selected inside `container`, as blocks: the editor's own cut of
 * its selection (formatting and citation chips kept), or, should the editor
 * not have it (a read-only editor may not follow the page's selection),
 * the selected text. Null when nothing in `container` is selected. */
function readSelection(editor: DraftEditor, container: HTMLElement): { blocks: DraftPartialBlock[]; rect: DOMRect } | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  // Only words of the findings themselves, not the bars around them.
  const node = range.commonAncestorContainer;
  const el = node instanceof Element ? node : node.parentElement;
  const inEditor = el?.closest(".bn-editor");
  if (!inEditor || !container.contains(inEditor)) return null;
  const text = sel.toString().trim();
  if (!text) return null;
  let blocks: DraftPartialBlock[] = [];
  try {
    blocks = withoutIds(editor.getSelectionCutBlocks().blocks as DraftPartialBlock[]);
  } catch {
    blocks = [];
  }
  if (!hasWords(blocks)) blocks = parseMarkdownToBlocks(text);
  return { blocks, rect: range.getBoundingClientRect() };
}

/**
 * Select words in a research item's findings and a "Note" button shows
 * over them; it opens a small card with the passage and an optional box
 * for the writer's own words, and saves the two as a new note — the words
 * first, then the passage as it is in the findings. Where the note is
 * tagged and linked is the caller's (`onSave`).
 *
 * Driven by the page's own selection (mouseup/keyup in `containerRef`),
 * never by watching the editor's DOM, which ProseMirror owns.
 */
export function PassageToNote({
  editor,
  containerRef,
  onSave,
}: {
  editor: DraftEditor;
  containerRef: RefObject<HTMLDivElement | null>;
  /** Resolves true once the note is saved. */
  onSave: (body: DraftPartialBlock[]) => Promise<boolean>;
}) {
  const [pick, setPick] = useState<{ blocks: DraftPartialBlock[]; rect: DOMRect } | null>(null);
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const floatRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // After the browser has settled the selection for this mouseup/keyup.
    const check = () =>
      setTimeout(() => {
        if (openRef.current) return;
        setPick(readSelection(editor, container));
      }, 0);
    // A press anywhere but on the button or the card lets the button go
    // (and a press in the findings may start a new selection).
    const press = (e: MouseEvent) => {
      if (floatRef.current?.contains(e.target as Node)) return;
      if (!openRef.current) setPick(null);
    };
    container.addEventListener("mouseup", check);
    container.addEventListener("keyup", check);
    document.addEventListener("mousedown", press);
    return () => {
      container.removeEventListener("mouseup", check);
      container.removeEventListener("keyup", check);
      document.removeEventListener("mousedown", press);
    };
  }, [editor, containerRef]);

  // The card is placed where the selection was; scrolling away closes the
  // button (an open card stays until closed).
  useEffect(() => {
    if (!pick || open) return;
    const away = () => setPick(null);
    window.addEventListener("scroll", away, true);
    return () => window.removeEventListener("scroll", away, true);
  }, [pick, open]);

  const close = () => {
    setOpen(false);
    setPick(null);
    setWords("");
    setError(null);
  };

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [open]);

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 1800);
    return () => clearTimeout(t);
  }, [saved]);

  const save = async () => {
    if (!pick || saving) return;
    setSaving(true);
    setError(null);
    const own = words.trim() ? parseMarkdownToBlocks(words.trim()) : [];
    const ok = await onSave([...own, ...pick.blocks]);
    setSaving(false);
    if (!ok) return setError("Couldn't save the note. Try again.");
    close();
    window.getSelection()?.removeAllRanges();
    setSaved(true);
  };

  if (saved) {
    return createPortal(
      <div role="status" className="fixed bottom-[24px] left-1/2 -translate-x-1/2 z-[100] inline-flex items-center gap-[6px] rounded-full bg-[var(--surface-inverse)] text-[var(--text-inverse)] text-xs font-semibold px-[12px] py-[6px] shadow-md">
        <Check size={12} strokeWidth={2.5} /> Note added
      </div>,
      document.body
    );
  }
  if (!pick) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const CARD_W = Math.min(380, vw - 32);
  const left = Math.max(16, Math.min(pick.rect.left + pick.rect.width / 2 - CARD_W / 2, vw - CARD_W - 16));
  // Under the selection, or over it when there's no room below.
  const below = pick.rect.bottom + 8;
  const cardTop = below + 260 > vh ? Math.max(16, pick.rect.top - 268) : below;
  const passage = pick.blocks.map((b) => blockPlainText(b)).filter(Boolean).join("\n");

  return createPortal(
    <div ref={floatRef}>
      {!open ? (
        <button
          type="button"
          // Keep the selection: a mousedown here would otherwise clear it.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setOpen(true)}
          title="Make a note from this passage"
          style={{ left: Math.max(16, Math.min(pick.rect.left + pick.rect.width / 2 - 36, vw - 88)), top: Math.max(8, pick.rect.top - 36) }}
          className="fixed z-[100] inline-flex items-center gap-[5px] text-xs font-semibold border-none rounded-full py-[5px] px-[10px] cursor-pointer bg-[var(--surface-inverse)] text-[var(--text-inverse)] shadow-md"
        >
          <NotebookPen size={12} strokeWidth={2} /> Note
        </button>
      ) : (
        <div
          role="dialog"
          aria-label="New note from this passage"
          style={{ left, top: cardTop, width: CARD_W }}
          className="fixed z-[100] rounded-[10px] border border-[var(--border-default)] bg-[var(--surface-raised)] shadow-lg p-[12px]"
        >
          <div className="flex items-center mb-[8px]">
            <span className="flex-1 text-xs font-semibold text-[var(--text-secondary)]">New note</span>
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="inline-flex items-center justify-center w-[22px] h-[22px] p-0 border-none rounded-full bg-transparent cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X size={12} strokeWidth={2} />
            </button>
          </div>
          <blockquote className="m-0 mb-[10px] pl-[10px] border-l-2 border-l-[var(--border-strong)] text-[13px] leading-[1.55] text-[var(--text-secondary)] max-h-[120px] overflow-y-auto whitespace-pre-wrap">
            {passage}
          </blockquote>
          <IntentComposer
            value={words}
            onChange={setWords}
            onSubmit={() => void save()}
            placeholder="Add your own words (optional)"
            submitLabel="Add note"
            submitAlwaysEnabled
            disabled={saving}
            autoFocus
          />
          <div className="mt-[6px] text-[11px] leading-[1.5] text-[var(--text-muted)]">
            {error ?? "Tagged like this research. The passage goes in as it is."}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
