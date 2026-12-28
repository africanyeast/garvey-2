"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { createExtension } from "@blocknote/core";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteDocument } from "@/app/components/draft/BlockNoteDocument";
import { draftSchema, type DraftBlock, type DraftPartialBlock } from "@/app/lib/writing-os/schema";

/** This edits one block, so Enter is a line break, never a new block. */
const lineBreakOnEnter = createExtension({
  key: "wosLineBreakOnEnter",
  keyboardShortcuts: {
    Enter: ({ editor }) => {
      editor.insertInlineContent("\n");
      return true;
    },
  },
});

/** Several blocks (a multi-paragraph paste) folded into the first, joined
 * by line breaks. */
function asOneBlock(blocks: DraftBlock[]): DraftPartialBlock {
  const [first, ...rest] = blocks;
  if (!rest.length) return first;
  const inline = (b: DraftBlock) => (Array.isArray(b.content) ? b.content : []);
  const content = [...inline(first), ...rest.flatMap((b) => [{ type: "text", text: "\n", styles: {} }, ...inline(b)])];
  return { type: first.type, props: first.props, content } as DraftPartialBlock;
}

/** A block's own shape, without the id/children an editor adds, so a block
 * read back from the editor compares equal to the content it was seeded with. */
const shapeOf = (b: { type?: unknown; props?: unknown; content?: unknown }) =>
  JSON.stringify({ type: b.type, props: b.props, content: b.content });

/** One block of the draft in an editor of its own, for its expanded view.
 * Re-seeded from `content` only while it isn't being typed into. */
export function BlockEditor({ content, onChange }: { content: DraftPartialBlock; onChange: (content: DraftPartialBlock) => void }) {
  const editor = useCreateBlockNote({ schema: draftSchema, initialContent: [content], extensions: [lineBreakOnEnter] }, []);

  // What this editor is meant to show. A change that merely echoes it (the
  // editor re-seeded from `content`) isn't an edit and isn't written back.
  const shown = useRef(content);
  useLayoutEffect(() => {
    shown.current = content;
    if (editor.isFocused()) return;
    const current = editor.document;
    if (current.length === 1 && shapeOf(current[0]) === shapeOf(content)) return;
    editor.replaceBlocks(current.map((x) => x.id), [content]);
  }, [editor, content]);

  const handleChange = useCallback(() => {
    if (!editor.document.length) return;
    const next = asOneBlock(editor.document);
    if (shapeOf(next) === shapeOf(shown.current)) return;
    onChange(next);
  }, [editor, onChange]);

  return (
    <div className="wos-block-editor font-sans text-base font-normal leading-[1.7]">
      <BlockNoteDocument editor={editor} onChange={handleChange} sideMenu={false} slashMenu={false} />
    </div>
  );
}
