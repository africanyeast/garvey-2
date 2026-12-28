"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Can, EllipsisVertical, FileText, Folder as FolderIcon, FolderInput, FolderMinus, Pencil } from "lucide-react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { useWritingOS } from "@/app/lib/writing-os/context";
import { folderHref, folderPath, type DirectoryRow, type FolderRow, type Sort, type SortKey, type WritingRow } from "@/app/lib/writing-os/directory";
import { formatDay, formatEdited } from "@/app/lib/writing-os/time";
import type { Folder } from "@/app/lib/writing-os/types";
import { DropdownMenu } from "@/app/components/shared/DropdownMenu";
import { MenuFlyoutRow, MenuRow } from "@/app/components/shared/MenuRow";
import { RowIconButton } from "@/app/components/shared/RowIconButton";
import { folderDropId } from "@/app/components/shell/TopBar";

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "title", label: "Title" },
  { key: "edited", label: "Last edited" },
  { key: "added", label: "Added" },
];
// Added is the last column, right-aligned, and the one a narrow window drops.
const grid = "grid gap-[12px] items-center px-[10px] grid-cols-[minmax(0,1fr)_110px] sm:grid-cols-[minmax(0,1fr)_130px_110px]";
const addedCell = "hidden sm:block text-right";

interface Actions {
  folders: Folder[];
  /** The folder being looked at, or null at the top. */
  at: string | null;
  renaming: string | null;
  onRenaming: (id: string | null) => void;
  onRemove: (row: DirectoryRow) => void;
}

/** Folders and writings in one list, with a heading per column to sort by. */
export function Directory({ rows, sort, onSort, ...actions }: Actions & { rows: DirectoryRow[]; sort: Sort; onSort: (key: SortKey) => void }) {
  const [menu, setMenu] = useState<string | null>(null);
  const menuFor = (id: string) => ({ menuOpen: menu === id, onMenu: (open: boolean) => setMenu(open ? id : null) });

  return (
    <div>
      {menu && <div className="fixed inset-0 z-[9]" onClick={() => setMenu(null)} />}
      <div className={`${grid} border-b border-[var(--border-default)] text-xs`}>
        {COLUMNS.map(({ key, label }) => {
          const active = sort.key === key;
          // Titles start at A; dates at the latest.
          const Arrow = (key === "title") === sort.reversed ? ArrowDown : ArrowUp;
          return (
            <div key={key} className={key === "added" ? addedCell : ""}>
              <button
                type="button"
                onClick={() => onSort(key)}
                title={active ? "Reverse the order" : `Sort by ${label.toLowerCase()}`}
                className={`inline-flex items-center gap-[4px] py-[8px] px-0 border-none bg-transparent cursor-pointer hover:text-[var(--text-primary)] ${key === "added" ? "flex-row-reverse" : ""} ${
                  active ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                }`}
              >
                {label}
                {active && <Arrow size={12} strokeWidth={2} />}
              </button>
            </div>
          );
        })}
      </div>
      {rows.length === 0 && (
        <p className="m-0 py-[28px] px-[10px] text-sm text-[var(--text-secondary)]">
          {actions.at ? "This folder is empty. Start a new writing here, or move one in from its ⋮ menu." : "Nothing here yet. Start a new writing from the top right."}
        </p>
      )}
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
      className={isOver ? "shadow-[inset_0_0_0_1.5px_var(--text-link)] rounded-[6px]" : ""}
      menuOpen={menuOpen}
      onMenu={onMenu}
      menu={
        <>
          <MenuRow
            icon={Pencil}
            label="Rename"
            onClick={() => {
              onMenu(false);
              onRenaming(row.id);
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
        <span className="min-w-0 flex items-center gap-[10px] h-[44px]">
          {icon}
          <NameInput
            initial={row.title}
            onDone={(title) => {
              onRenaming(null);
              if (title !== row.title) renameFolder(row.id, title);
            }}
          />
        </span>
      ) : (
        <Link href={folderHref(row.id)} draggable={false} className="min-w-0 flex items-center gap-[10px] h-[44px] text-[var(--text-primary)] no-underline">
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

function WritingLine({ row, folders, at, onRemove, menuOpen, onMenu }: LineProps & { row: WritingRow }) {
  const { fileProject } = useWritingOS();
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: row.id });
  const moveTo = (folder: string | null) => {
    onMenu(false);
    fileProject(row.project.slug, folder);
  };
  const others = folders.filter((f) => f.id !== at);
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
          {(others.length > 0 || at) && (
            <MenuFlyoutRow icon={FolderInput} label="Move to">
              {others.map((f) => (
                <MenuRow key={f.id} icon={FolderIcon} label={folderPath(folders, f.id).map((x) => x.title).join(" / ")} onClick={() => moveTo(f.id)} />
              ))}
              {at && <MenuRow icon={FolderMinus} label="Out of all folders" onClick={() => moveTo(null)} />}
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
      <Link href={`/${row.project.slug}`} draggable={false} className="min-w-0 flex items-center gap-[10px] h-[44px] text-[var(--text-primary)] no-underline">
        <FileText size={17} strokeWidth={1.7} className="shrink-0 text-[var(--text-muted)]" />
        <span className="text-sm font-medium truncate">{row.title}</span>
      </Link>
    </Line>
  );
}

/** A row: what it is, its two dates, and its ⋮ menu just outside the list
 * so the dates reach its edge. */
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
    // Padded out past the list's edge, so reaching for ⋮ keeps the row hovered.
    <div className="wos-row relative mr-[-32px] pr-[32px]">
      <div
        ref={innerRef}
        {...listeners}
        className={`${grid} relative border-b border-[var(--border-default)] text-[13px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] ${className}`}
      >
        {children}
        <span suppressHydrationWarning className="whitespace-nowrap">{formatEdited(row.edited)}</span>
        <span suppressHydrationWarning className={`${addedCell} whitespace-nowrap`}>{formatDay(row.added)}</span>
      </div>
      <div className="absolute right-[2px] top-[11px]">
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
