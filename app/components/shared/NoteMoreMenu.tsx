"use client";

import { useState } from "react";
import type { MouseEvent } from "react";
import { EllipsisVertical, Can, CircleCheck, RotateCcw, Pin, PinOff, Merge, Split } from "lucide-react";
import { RowIconButton } from "@/app/components/shared/RowIconButton";
import { DropdownMenu } from "@/app/components/shared/DropdownMenu";
import { MenuRow } from "@/app/components/shared/MenuRow";
import { ConfirmDialog } from "@/app/components/shared/ConfirmDialog";

/**
 * The one row-level action for a note/inbox item — a quiet "more" (⋮)
 * affordance rather than a trash can, since a note has several things you
 * might do to it (delete today, more later) and a bare trash can overclaims.
 * Used identically by NoteRow and NoteDetail, positioned top-right in both
 * — same corner as NoteDeleteButton before it. `className` sets that
 * position; it's applied alone (not alongside a default `relative`) so a
 * caller's `absolute ...` isn't fighting a baked-in `position` utility.
 *
 * "Move to trash" confirms through the same `ConfirmDialog` the sidebar
 * uses for deleting a project — one shared yes/no component for every
 * destructive action, not a second one-off for notes.
 *
 * `onToggleResolved` adds "Close note" / "Reopen note" — for the opened
 * note, which has no check box of its own (a list row keeps its box).
 * `onTogglePinned` adds "Pin note" / "Unpin note" — where the list sorts
 * pinned notes first (the Notes panel).
 * `onMerge` adds "Merge with…", which starts picking notes to merge with
 * this one, and `onUnmerge` "Unmerge", confirmed first, for a note made by
 * merging (artifacts/MERGE_SPEC.md).
 */
export function NoteMoreMenu({
  onDelete,
  resolved = false,
  onToggleResolved,
  pinned = false,
  onTogglePinned,
  onMerge,
  onUnmerge,
  reveal = true,
  className = "relative",
  noun = "note",
}: {
  onDelete: () => void;
  resolved?: boolean;
  onToggleResolved?: () => void;
  pinned?: boolean;
  onTogglePinned?: () => void;
  onMerge?: () => void;
  onUnmerge?: () => void;
  reveal?: boolean;
  className?: string;
  /** What the thing is called in the menu ("note", "research"). */
  noun?: string;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [unmerging, setUnmerging] = useState(false);

  return (
    <div className={className}>
      {open && <div className="fixed inset-0 z-[9]" onClick={() => setOpen(false)} />}
      <RowIconButton
        icon={<EllipsisVertical size={14} strokeWidth={1.8} />}
        label="More actions"
        reveal={reveal}
        onClick={(e: MouseEvent) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      />
      {open && (
        <DropdownMenu className="right-[0] top-[24px]">
          {onMerge && (
            <MenuRow
              icon={Merge}
              label="Merge with…"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                onMerge();
              }}
            />
          )}
          {onUnmerge && (
            <MenuRow
              icon={Split}
              label="Unmerge"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                setUnmerging(true);
              }}
            />
          )}
          {onTogglePinned && (
            <MenuRow
              icon={pinned ? PinOff : Pin}
              label={pinned ? `Unpin ${noun}` : `Pin ${noun}`}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                onTogglePinned();
              }}
            />
          )}
          {onToggleResolved && (
            <MenuRow
              icon={resolved ? RotateCcw : CircleCheck}
              label={resolved ? `Reopen ${noun}` : `Close ${noun}`}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                onToggleResolved();
              }}
            />
          )}
          <MenuRow
            icon={Can}
            label="Delete"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
              setConfirming(true);
            }}
          />
        </DropdownMenu>
      )}
      {unmerging && onUnmerge && (
        <ConfirmDialog
          title="Unmerge this note?"
          message="The notes it was made from come back from Trash as they were, and this note is deleted, with any edits made to it since the merge."
          confirmLabel="Unmerge"
          onConfirm={() => {
            setUnmerging(false);
            onUnmerge();
          }}
          onCancel={() => setUnmerging(false)}
        />
      )}
      {confirming && (
        <ConfirmDialog
          title="Move to trash?"
          message={`This ${noun} will be moved to trash. You can restore it later.`}
          confirmLabel="Move to trash"
          onConfirm={() => {
            setConfirming(false);
            onDelete();
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
