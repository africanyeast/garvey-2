"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Can, EllipsisVertical, FileText, Folder as FolderIcon, FolderInput, FolderMinus, Pencil } from "lucide-react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { useWritingOS } from "@/app/lib/writing-os/context";
import { folderHref, folderPath, type DirectoryRow, type FolderRow, type WritingRow } from "@/app/lib/writing-os/directory";
import { formatEdited } from "@/app/lib/writing-os/time";
import type { Folder } from "@/app/lib/writing-os/types";
import { DropdownMenu } from "@/app/components/shared/DropdownMenu";
import { MenuFlyoutRow, MenuRow } from "@/app/components/shared/MenuRow";
import { RowIconButton } from "@/app/components/shared/RowIconButton";
import { folderDropId } from "@/app/components/shell/TopBar";

interface Actions {
  folders: Folder[];
  renaming?: string | null;
  onRenaming?: (id: string | null) => void;
  onRemove: (row: DirectoryRow) => void;
  /** Tells this list's drags from another's: a writing can be in both
   * Recent and All. */
  name: string;
  /** Shows the folder each writing is in (Recent, which spans them all). */
  showFolder?: boolean;
}

/** What a drag id (`<list>:<writing>`) is dragging. */
export const writingOfDragId = (dragId: string) => dragId.slice(dragId.indexOf(":") + 1);

/** Folders and writings, a line each: what it is, when it was last edited,
 * and a ⋮ menu. Recent and All are both this. */
export function Directory({ rows, ...actions }: Actions & { rows: DirectoryRow[] }) {
  const [menu, setMenu] = useState<string | null>(null);
  const menuFor = (id: string) => ({ menuOpen: menu === id, onMenu: (open: boolean) => setMenu(open ? id : null) });

  return (
    <div>
      {menu && <div className="fixed inset-0 z-[9]" onClick={() => setMenu(null)} />}
      {rows.map((row) =>
        row.kind === "folder" ? <FolderLine key={row.id} row={row} {...actions} {...menuFor(row.id)} /> : <WritingLine key={row.id} row={row} {...actions} {...menuFor(row.id)} />
      )}
    </div>
  );
}

type LineProps = Actions & { menuOpen: boolean; onMenu: (open: boolean) => void };

function FolderLine({ row, renaming, onRenaming, onRemove, menuOpen, onMenu }: LineProps & { row: FolderRow }) {
  const { renameFolder } = useWritingOS();
  const { setNodeRef, isOver } = useDroppable({ id: folderDropId(row.id) });
  const icon = <FolderIcon size={17} strokeWidth={1.7} className="shrink-0 text-[var(--text-muted)] fill-neutral-100" />;
  return (
    <Line
      row={row}
      innerRef={setNodeRef}
      className={isOver ? "shadow-[inset_0_0_0_1.5px_var(--text-link)]" : ""}
      menuOpen={menuOpen}
      onMenu={onMenu}
      menu={
        <>
          <MenuRow
            icon={Pencil}
            label="Rename"
            onClick={() => {
              onMenu(false);
              onRenaming?.(row.id);
            }}
          />
          <MenuRow
            icon={Can}
            label="Delete"
            onClick={() => {
              onMenu(false);
              onRemove(row);
            }}
          />
        </>
      }
    >
      {renaming === row.id ? (
        <span className="min-w-0 flex-1 flex items-center gap-[10px] h-[40px]">
          {icon}
          <NameInput
            initial={row.title}
            onDone={(title) => {
              onRenaming?.(null);
              if (title !== row.title) renameFolder(row.id, title);
            }}
          />
        </span>
      ) : (
        <Link href={folderHref(row.id)} draggable={false} className="min-w-0 flex-1 flex items-center gap-[10px] h-[40px] text-[var(--text-primary)] no-underline">
          {icon}
          <span className="text-sm font-medium truncate">{row.title}</span>
          <span title={`${row.count} ${row.count === 1 ? "writing" : "writings"}`} className="shrink-0 text-xs text-[var(--text-muted)] tabular-nums">
            {row.count}
          </span>
        </Link>
      )}
    </Line>
  );
}

function WritingLine({ row, folders, name, showFolder, onRemove, menuOpen, onMenu }: LineProps & { row: WritingRow }) {
  const { fileProject } = useWritingOS();
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: `${name}:${row.id}` });
  const moveTo = (folder: string | null) => {
    onMenu(false);
    fileProject(row.project.slug, folder);
  };
  // Everything it's inside, outermost first; its own folder is the last.
  const path = folderPath(folders, row.project.folder);
  const own = path.at(-1);
  const others = folders.filter((f) => f.id !== own?.id);
  return (
    <Line
      row={row}
      innerRef={setNodeRef}
      listeners={listeners}
      className={isDragging ? "opacity-50" : ""}
      menuOpen={menuOpen}
      onMenu={onMenu}
      menu={
        <>
          {(others.length > 0 || own) && (
            <MenuFlyoutRow icon={FolderInput} label="Move to">
              {others.map((f) => (
                <MenuRow key={f.id} icon={FolderIcon} label={folderPath(folders, f.id).map((x) => x.title).join(" / ")} onClick={() => moveTo(f.id)} />
              ))}
              {own && <MenuRow icon={FolderMinus} label="Out of all folders" onClick={() => moveTo(null)} />}
            </MenuFlyoutRow>
          )}
          <MenuRow
            icon={Can}
            label="Move to trash"
            onClick={() => {
              onMenu(false);
              onRemove(row);
            }}
          />
        </>
      }
    >
      <Link href={`/${row.project.slug}`} draggable={false} className="min-w-0 flex-1 flex items-center gap-[10px] h-[40px] text-[var(--text-primary)] no-underline">
        <FileText size={17} strokeWidth={1.7} className="shrink-0 text-[var(--text-muted)]" />
        <span className="text-sm font-medium truncate">{row.title}</span>
        {showFolder && own && <span className="shrink-0 max-w-[40%] truncate text-xs text-[var(--text-muted)]">{own.title}</span>}
      </Link>
    </Line>
  );
}

/** A row: what it is, when it was last edited, and its ⋮ menu just outside
 * the list, so the dates stay on its edge. */
function Line({
  row,
  innerRef,
  listeners,
  className,
  menu,
  menuOpen,
  onMenu,
  children,
}: {
  row: DirectoryRow;
  innerRef: (el: HTMLElement | null) => void;
  listeners?: ReturnType<typeof useDraggable>["listeners"];
  className: string;
  menu: ReactNode;
  menuOpen: boolean;
  onMenu: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    // Out by its own padding, so icons and dates line up with the headings;
    // and past that on the right, so reaching for ⋮ keeps the row hovered.
    <div className="wos-row relative ml-[-10px] mr-[-42px] pr-[32px]">
      <div
        ref={innerRef}
        {...listeners}
        className={`flex items-center justify-between gap-[16px] px-[10px] rounded-[6px] text-[13px] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] ${className}`}
      >
        {children}
        <span suppressHydrationWarning className="shrink-0 whitespace-nowrap">{formatEdited(row.edited)}</span>
      </div>
      <div className="absolute right-[2px] top-[9px]">
        <RowIconButton
          icon={<EllipsisVertical size={15} strokeWidth={1.8} />}
          label={row.kind === "folder" ? "Folder options" : "Writing options"}
          reveal={!menuOpen}
          className="focus-visible:opacity-100!"
          onClick={() => onMenu(!menuOpen)}
        />
        {menuOpen && <DropdownMenu>{menu}</DropdownMenu>}
      </div>
    </div>
  );
}

/** A folder's name, being edited: Enter or leaving it keeps it, Escape
 * keeps the old one. */
function NameInput({ initial, onDone }: { initial: string; onDone: (title: string) => void }) {
  const [value, setValue] = useState(initial);
  const done = useRef(false);
  const finish = (title: string) => {
    if (done.current) return;
    done.current = true;
    onDone(title.trim() || initial);
  };
  return (
    <input
      autoFocus
      aria-label="Folder name"
      value={value}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(value);
        else if (e.key === "Escape") finish(initial);
      }}
      onBlur={() => finish(value)}
      className="flex-1 min-w-0 p-0 text-sm font-medium bg-transparent border-none outline-none text-[var(--text-primary)]"
    />
  );
}
