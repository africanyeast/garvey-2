"use client";

import { useLayoutEffect, useMemo } from "react";
import { useCreateBlockNote } from "@blocknote/react";
import { draftSchema, type DraftPartialBlock } from "./schema";
import { blockPlainText } from "./blockText";

const EMPTY_BLOCKS: DraftPartialBlock[] = [{ type: "paragraph" }];

/** Nothing but empty paragraphs: a stored empty text (`[{ type:
 * "paragraph" }]`) and the editor's own empty document read the same. */
const isBlank = (blocks: DraftPartialBlock[]) =>
  blocks.every((b) => b.type === "paragraph" && !blockPlainText(b).trim() && !(b as { children?: unknown[] }).children?.length);

/**
 * The editor for one note-like text (a note's body, a research item's brief
 * or findings). Keyed on `id`, so switching to another note re-creates it
 * rather than diffing blocks across two unrelated notes; seeded from that
 * note's stored blocks. Later changes to `blocks` reach the editor only
 * while it isn't being typed into (`isFocused()` false), so an external
 * update (an attachment's OCR text) still lands after the first mount.
 */
export function useNoteEditor(id: string | number, blocks: DraftPartialBlock[]) {
  const initialContent = useMemo(() => (blocks.length > 0 ? blocks : EMPTY_BLOCKS), [id]); // eslint-disable-line react-hooks/exhaustive-deps -- deliberately keyed on `id` only
  const editor = useCreateBlockNote({ schema: draftSchema, initialContent }, [id]);
  useLayoutEffect(() => {
    if (editor.isFocused()) return;
    const next = blocks.length > 0 ? blocks : EMPTY_BLOCKS;
    if (JSON.stringify(editor.document) === JSON.stringify(next)) return;
    // Re-seeding an empty editor with an empty text would only fire its
    // onChange, and save an edit nobody made.
    if (isBlank(next) && isBlank(editor.document as DraftPartialBlock[])) return;
    editor.replaceBlocks(editor.document, next);
  }, [editor, blocks]);
  return editor;
}
