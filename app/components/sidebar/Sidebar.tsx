"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  EllipsisVertical,
  FileText,
  Folder as FolderIcon,
  FolderInput,
  FolderMinus,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Inbox,
  Pencil,
  Plus,
  Search,
  Can,
  GripVertical,
  Sparkles,
  UserPen,
} from "lucide-react";
import {
  DndContext,
  closestCenter,
  pointerWithin,
  useDroppable,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Folder, Project } from "@/app/lib/writing-os/types";
import { projectDisplayTitle } from "@/app/lib/writing-os/types";
import { AGENT_PLUGINS } from "@/lib/plugins/writing-assist/agents";
import { useWritingOS } from "@/app/lib/writing-os/context";
import { RowIconButton } from "@/app/components/shared/RowIconButton";
import { DropdownMenu } from "@/app/components/shared/DropdownMenu";
import { MenuFlyoutRow, MenuRow } from "@/app/components/shared/MenuRow";
import { ConfirmDialog } from "@/app/components/shared/ConfirmDialog";
import { SearchModal } from "@/app/components/search/SearchModal";

const CLOSED_FOLDERS_KEY = "garvey.sidebar.closedFolders";
function readClosedFolders(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(CLOSED_FOLDERS_KEY) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}
// A project's drag id, apart from writings' (their slugs).
const folderDragId = (id: string) => `folder:${id}`;
const isFolderDragId = (id: UniqueIdentifier) => String(id).startsWith("folder:");
const folderOfDragId = (id: UniqueIdentifier) => String(id).slice("folder:".length);
// An open project's space under its row, a drop target of its own.
const areaDragId = (id: string) => `into:${id}`;
const isAreaDragId = (id: UniqueIdentifier) => String(id).startsWith("into:");
const folderOfAreaId = (id: UniqueIdentifier) => String(id).slice("into:".length);

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    projectsList,
    addProjectToList,
    removeProjectFromList,
    reorderProjectsInList,
    folders,
    createFolder,
    renameFolder,
    deleteFolder,
    reorderFolders,
  } = useWritingOS();
  const [menuOpenSlug, setMenuOpenSlug] = useState<string | null>(null);
  const [confirmProject, setConfirmProject] = useState<Project | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  // A new blank writing, opened. Its type is picked on its page.
  const creating = useRef(false);
  const createProject = async (folder?: string) => {
    if (creating.current) return;
    creating.current = true;
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(folder ? { folder } : {}),
      });
      if (!res.ok) return;
      const project: Project = await res.json();
      addProjectToList(project);
      router.push(`/${project.slug}`);
    } finally {
      creating.current = false;
    }
  };
  const latest = useRef(createProject);
  useEffect(() => {
    latest.current = createProject;
  });

  // ⌘K / ⌃K search. ⌃N a new writing, from anywhere, the editor included
  // (⌘N never reaches the page: the browser keeps it).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === "k") {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && key === "n") {
        e.preventDefault();
        e.stopPropagation();
        void latest.current();
      }
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, []);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  // A drag that actually moved the item ends in a native "click" on the
  // anchor right after pointerup — swallow that one click so dragging a
  // project doesn't also navigate to it.
  const justDraggedSlug = useRef<string | null>(null);

  // Projects (folders of writings): which are shut, kept per device. A new
  // one starts open. (Read on first render: the projects themselves only
  // arrive after mount, so the server's render never differs.)
  const [closedFolders, setClosedFolders] = useState<Set<string>>(readClosedFolders);
  useEffect(() => {
    try {
      localStorage.setItem(CLOSED_FOLDERS_KEY, JSON.stringify([...closedFolders]));
    } catch {}
  }, [closedFolders]);
  const setFolderOpen = (id: string, open: boolean) =>
    setClosedFolders((prev) => {
      if (prev.has(id) === !open) return prev;
      const next = new Set(prev);
      if (open) next.delete(id);
      else next.add(id);
      return next;
    });
  const [menuOpenFolder, setMenuOpenFolder] = useState<string | null>(null);
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [confirmFolder, setConfirmFolder] = useState<Folder | null>(null);

  const folderIds = new Set(folders.map((f) => f.id));
  /** The list a writing sits in: its project, or null for the loose list
   * (also for a project that no longer exists). */
  const containerOf = (p: Project): string | null => (p.folder && folderIds.has(p.folder) ? p.folder : null);
  const itemsIn = (folder: string | null) => projectsList.filter((p) => containerOf(p) === folder);

  const newFolder = async () => {
    const folder = await createFolder();
    if (folder) setRenamingFolder(folder.id);
  };

  /** Files `slug` at the top of `folder`'s list (null: the loose list).
   * The project stays open or shut as it was. */
  const moveTo = (slug: string, folder: string | null) => {
    const rest = itemsIn(folder).filter((p) => p.slug !== slug);
    reorderProjectsInList([slug, ...rest.map((p) => p.slug)], folder);
  };

  // Dragging a project only meets other projects; a writing meets both
  // (drop it on a project's row to file it there).
  // A writing over a row (a writing's, a project's) goes by the row; over
  // the open space of a project (its "Drag writings here", the gap under
  // its last writing), into that project.
  const collisions: CollisionDetection = (args) => {
    const draggingFolder = isFolderDragId(args.active.id);
    const scoped = draggingFolder
      ? { ...args, droppableContainers: args.droppableContainers.filter((c) => isFolderDragId(c.id)) }
      : args;
    const hit = pointerWithin(scoped);
    const rows = hit.filter((c) => !isAreaDragId(c.id));
    if (rows.length) return rows;
    if (hit.length) return hit;
    return closestCenter({ ...scoped, droppableContainers: scoped.droppableContainers.filter((c) => !isAreaDragId(c.id)) });
  };

  const handleDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const activeId = String(active.id);
    const overId = String(over.id);

    if (isFolderDragId(activeId)) {
      if (!isFolderDragId(overId)) return;
      const ids = folders.map((f) => f.id);
      const oldIndex = ids.indexOf(folderOfDragId(activeId));
      const newIndex = ids.indexOf(folderOfDragId(overId));
      if (oldIndex === -1 || newIndex === -1) return;
      reorderFolders(arrayMove(ids, oldIndex, newIndex));
      return;
    }

    const moving = projectsList.find((p) => p.slug === activeId);
    if (!moving) return;
    justDraggedSlug.current = activeId;
    const from = containerOf(moving);

    // Into a project's open space: at the end of its list.
    if (isAreaDragId(overId)) {
      const target = folderOfAreaId(overId);
      const rest = itemsIn(target).filter((p) => p.slug !== activeId).map((p) => p.slug);
      reorderProjectsInList([...rest, activeId], target === from ? undefined : target);
      return;
    }

    // Onto a project's own row: into it, at the top.
    if (isFolderDragId(overId)) {
      const target = folderOfDragId(overId);
      if (target !== from) moveTo(activeId, target);
      return;
    }

    const overProject = projectsList.find((p) => p.slug === overId);
    if (!overProject) return;
    const target = containerOf(overProject);
    const list = itemsIn(target).map((p) => p.slug);
    if (target === from) {
      const oldIndex = list.indexOf(activeId);
      const newIndex = list.indexOf(overId);
      if (oldIndex === -1 || newIndex === -1) return;
      reorderProjectsInList(arrayMove(list, oldIndex, newIndex));
    } else {
      // Into another list, in the place of the writing it was dropped on.
      const at = list.indexOf(overId);
      list.splice(at === -1 ? 0 : at, 0, activeId);
      reorderProjectsInList(list, target);
    }
  };

  const isInbox = pathname === "/inbox" || pathname === "/";
  const isStyle = pathname === "/style";
  const isTrash = pathname === "/trash";
  const isInspector = pathname === "/plugins" || pathname?.startsWith("/plugins/");
  const activeSlug =
    !isInbox && !isStyle && !isTrash && !isInspector ? pathname?.split("/").filter(Boolean)[0] : null;

  // A writing just opened is never hidden in a shut project. Only on
  // opening it: moving the open writing into a shut project leaves it shut.
  const activeFolder = projectsList.find((p) => p.slug === activeSlug)?.folder;
  const [shownSlug, setShownSlug] = useState<string | null | undefined>(undefined);
  if (activeSlug !== shownSlug && (activeFolder || projectsList.length)) {
    setShownSlug(activeSlug);
    if (activeFolder) setFolderOpen(activeFolder, true);
  }

  const row = (project: Project) => (
    <SortableProjectRow
      key={project.slug}
      project={project}
      container={containerOf(project)}
      folders={folders}
      onMove={(folder) => {
        setMenuOpenSlug(null);
        moveTo(project.slug, folder);
      }}
      active={activeSlug === project.slug}
      menuOpen={menuOpenSlug === project.slug}
      onToggleMenu={() => setMenuOpenSlug(menuOpenSlug === project.slug ? null : project.slug)}
      onDelete={() => {
        setMenuOpenSlug(null);
        setConfirmProject(project);
      }}
      onClickCapture={(e) => {
        if (justDraggedSlug.current === project.slug) {
          e.preventDefault();
          justDraggedSlug.current = null;
        }
      }}
    />
  );

  const deleteProject = async (project: Project) => {
    const res = await fetch(`/api/projects/${project.slug}`, { method: "DELETE" });
    if (!res.ok) return;
    removeProjectFromList(project.slug);
    if (activeSlug === project.slug) router.push("/inbox");
  };

  return (
    // Full height: the top (name, Inbox, Search, Plugins) and the bottom
    // (Style, Trash) stay put, with no rule between; only the Writing list
    // scrolls between them.
    <div className="w-[252px] h-full shrink-0 bg-neutral-0 border-r border-[var(--border-default)] flex flex-col relative">
      {(menuOpenSlug || menuOpenFolder) && (
        <div
          className="fixed inset-0 z-[9]"
          onClick={() => {
            setMenuOpenSlug(null);
            setMenuOpenFolder(null);
          }}
        />
      )}
      <div className="shrink-0 flex flex-col gap-[22px] pt-[20px] px-[14px] pb-[22px]">
        <div className="flex items-center gap-[8px] px-[6px]">
          <span className={`text-xs font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]`}>
            Garvey
          </span>
        </div>

        <div className="flex flex-col gap-[2px]">
          <Link
            href="/inbox"
            aria-current={isInbox ? "page" : undefined}
            className="wos-list-row py-[9px] px-[10px] rounded-sm"
          >
            <Inbox size={17} />
            <span className="text-[12px] font-semibold flex-1">Inbox</span>
          </Link>

          <button
            onClick={() => setSearchOpen(true)}
            className="wos-list-row py-[9px] px-[10px] rounded-sm text-left"
          >
            <Search size={17} />
            <span className="text-[12px] font-semibold flex-1">Search</span>
          </button>
          <Link
            href="/plugins"
            aria-current={isInspector ? "page" : undefined}
            className="wos-list-row py-[9px] px-[10px] rounded-sm"
          >
            <Sparkles size={16} />
            <span className="text-[12px] font-semibold">Plugins</span>
          </Link>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col gap-[2px] px-[14px] pb-[14px]">
        <div className="flex items-center px-[10px] mb-[6px]">
          <span className="flex-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">Writing</span>
          <RowIconButton
            icon={<FolderPlus size={15} strokeWidth={1.8} />}
            label="New project"
            reveal={false}
            onClick={() => void newFolder()}
          />
          <RowIconButton icon={<Plus size={15} strokeWidth={1.8} />} label="New writing (⌃N)" onClick={() => void createProject()} />
        </div>

        <DndContext sensors={sensors} collisionDetection={collisions} onDragEnd={handleDragEnd}>
          {/* Projects first, each a dropdown of its writings; then every
           * writing not in one. Each row is marked by its agent's icon. */}
          <SortableContext items={folders.map((f) => folderDragId(f.id))} strategy={verticalListSortingStrategy}>
            {folders.map((folder) => {
              const items = itemsIn(folder.id);
              const open = !closedFolders.has(folder.id);
              return (
                <div key={folder.id} className="flex flex-col gap-[2px]">
                  <SortableFolderRow
                    folder={folder}
                    open={open}
                    renaming={renamingFolder === folder.id}
                    menuOpen={menuOpenFolder === folder.id}
                    onToggle={() => setFolderOpen(folder.id, !open)}
                    onToggleMenu={() => setMenuOpenFolder(menuOpenFolder === folder.id ? null : folder.id)}
                    onNewWriting={() => {
                      setMenuOpenFolder(null);
                      setFolderOpen(folder.id, true);
                      void createProject(folder.id);
                    }}
                    onStartRename={() => {
                      setMenuOpenFolder(null);
                      setRenamingFolder(folder.id);
                    }}
                    onRename={(title) => {
                      setRenamingFolder(null);
                      renameFolder(folder.id, title);
                    }}
                    onDelete={() => {
                      setMenuOpenFolder(null);
                      setConfirmFolder(folder);
                    }}
                  />
                  {open && (
                    <FolderDropArea folderId={folder.id}>
                      <SortableContext items={items.map((p) => p.slug)} strategy={verticalListSortingStrategy}>
                        {items.map(row)}
                      </SortableContext>
                      {items.length === 0 && (
                        <span className="py-[6px] px-[10px] text-[11px] text-[var(--text-muted)]">
                          Drag writings here
                        </span>
                      )}
                    </FolderDropArea>
                  )}
                </div>
              );
            })}
          </SortableContext>
          <SortableContext items={itemsIn(null).map((p) => p.slug)} strategy={verticalListSortingStrategy}>
            {itemsIn(null).map(row)}
          </SortableContext>
        </DndContext>

      </div>

      <div className="shrink-0 flex flex-col gap-[2px] pt-[14px] pb-[20px] px-[14px]">
        <Link
          href="/style"
          aria-current={isStyle ? "page" : undefined}
          className="wos-list-row py-[9px] px-[10px] rounded-sm"
        >
          <UserPen size={16} />
          <span className="text-[12px] font-semibold">Style</span>
        </Link>
        <Link
          href="/trash"
          aria-current={isTrash ? "page" : undefined}
          className="wos-list-row py-[9px] px-[10px] rounded-sm"
        >
          <Can size={16} />
          <span className="text-[12px] font-semibold">Trash</span>
        </Link>
      </div>

      {confirmProject && (
        <ConfirmDialog
          title="Move to trash?"
          message={`"${projectDisplayTitle(confirmProject)}" will be moved to trash. You can restore it later.`}
          confirmLabel="Move to trash"
          onConfirm={() => {
            deleteProject(confirmProject);
            setConfirmProject(null);
          }}
          onCancel={() => setConfirmProject(null)}
        />
      )}

      {confirmFolder && (
        <ConfirmDialog
          title="Delete project?"
          message={`"${confirmFolder.title}" will be deleted. Its writings stay, back in the Writing list.`}
          confirmLabel="Delete project"
          onConfirm={() => {
            deleteFolder(confirmFolder.id);
            setConfirmFolder(null);
          }}
          onCancel={() => setConfirmFolder(null)}
        />
      )}

      {searchOpen && <SearchModal onClose={() => setSearchOpen(false)} />}
    </div>
  );
}

function SortableProjectRow({
  project,
  container,
  folders,
  onMove,
  active,
  menuOpen,
  onToggleMenu,
  onDelete,
  onClickCapture,
}: {
  project: Project;
  /** The list it sits in: its project's id, or null. */
  container: string | null;
  folders: Folder[];
  onMove: (folder: string | null) => void;
  active: boolean;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onDelete: () => void;
  onClickCapture?: (e: MouseEvent) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver, active: dragged } = useSortable({
    id: project.slug,
    data: { container },
  });
  // Rows only make room for a writing dragged within their own list; one
  // coming from another list is shown where it will land by a line.
  const sameList = !!dragged && !isFolderDragId(dragged.id) && dragged.data.current?.container === container;
  const dropLine = isOver && !!dragged && !isFolderDragId(dragged.id) && !sameList;
  // Its agent's icon, whether or not that plugin is on: it keeps its agent.
  const Icon = project.agent ? AGENT_PLUGINS[project.agent].agent.icon : FileText;

  return (
    <Link
      ref={setNodeRef}
      style={{
        transform: isDragging || sameList ? CSS.Transform.toString(transform) : undefined,
        transition,
        opacity: isDragging ? 0.5 : 1,
        gap: 7,
        boxShadow: dropLine ? "inset 0 2px 0 var(--text-link)" : undefined,
      }}
      href={`/${project.slug}`}
      onClickCapture={onClickCapture}
      aria-current={active ? "page" : undefined}
      className="wos-row wos-list-row group relative py-[9px] pr-[8px] pl-[10px] rounded-sm"
    >
      <span
        {...attributes}
        {...listeners}
        className={`absolute left-[-3px] top-1/2 -translate-y-1/2 cursor-grab text-[var(--text-muted)] touch-none ${isDragging ? "" : "opacity-0 group-hover:opacity-100"}`}
        onClick={(e) => e.preventDefault()}
      >
        <GripVertical size={13} strokeWidth={1.8} />
      </span>
      {/* Small, light and muted, one stroke for every type, and close to
       * its title (the row's gap is set inline above). */}
      <span className="w-[15px] shrink-0 flex justify-center text-[var(--text-muted)]">
        <Icon size={15} strokeWidth={1.6} absoluteStrokeWidth />
      </span>
      <span className="text-xs font-medium flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
        {projectDisplayTitle(project)}
      </span>
      <RowIconButton
        icon={<EllipsisVertical size={13} strokeWidth={1.8} />}
        label="Writing options"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggleMenu();
        }}
      />
      {menuOpen && (
        <DropdownMenu className="right-[4px]">
          {folders.length > 0 && (
            <MenuFlyoutRow icon={FolderInput} label="Move to">
              {folders.map((f) => (
                <MenuRow
                  key={f.id}
                  icon={FolderIcon}
                  label={f.title}
                  active={container === f.id}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (container !== f.id) onMove(f.id);
                  }}
                />
              ))}
              {container && (
                <MenuRow
                  icon={FolderMinus}
                  label="Out of project"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onMove(null);
                  }}
                />
              )}
            </MenuFlyoutRow>
          )}
          <MenuRow
            icon={Can}
            label="Delete"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDelete();
            }}
          />
        </DropdownMenu>
      )}
    </Link>
  );
}

/** A project: a named dropdown of writings. Click to open or shut it; drop
 * a writing on it to file it there; drag its grip to move it among the
 * other projects. */
function SortableFolderRow({
  folder,
  open,
  renaming,
  menuOpen,
  onToggle,
  onToggleMenu,
  onNewWriting,
  onStartRename,
  onRename,
  onDelete,
}: {
  folder: Folder;
  open: boolean;
  renaming: boolean;
  menuOpen: boolean;
  onToggle: () => void;
  onToggleMenu: () => void;
  onNewWriting: () => void;
  onStartRename: () => void;
  onRename: (title: string) => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver, active } = useSortable({
    id: folderDragId(folder.id),
  });
  const draggingFolder = !!active && isFolderDragId(active.id);
  // A writing held over it: it will go in.
  const dropInto = isOver && !!active && !draggingFolder;
  // A chevron, open or shut, in the icon's place.
  const Icon = open ? ChevronDown : ChevronRight;
  const stop = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      ref={setNodeRef}
      role="button"
      aria-expanded={open}
      onClick={() => !renaming && onToggle()}
      style={{
        transform: draggingFolder ? CSS.Transform.toString(transform) : undefined,
        transition,
        opacity: isDragging ? 0.5 : 1,
        gap: 7,
        boxShadow: dropInto ? "inset 0 0 0 1.5px var(--text-link)" : undefined,
      }}
      className={`wos-row wos-list-row group relative py-[9px] pr-[8px] pl-[10px] rounded-sm cursor-pointer ${dropInto ? "bg-[var(--surface-hover)]" : ""}`}
    >
      <span
        {...attributes}
        {...listeners}
        className={`absolute left-[-3px] top-1/2 -translate-y-1/2 cursor-grab text-[var(--text-muted)] touch-none ${isDragging ? "" : "opacity-0 group-hover:opacity-100"}`}
        onClick={stop}
      >
        <GripVertical size={13} strokeWidth={1.8} />
      </span>
      <span className="w-[15px] shrink-0 flex justify-center text-[var(--text-muted)]">
        <Icon size={15} strokeWidth={1.6} absoluteStrokeWidth />
      </span>
      {renaming ? (
        <FolderTitleInput initial={folder.title} onDone={onRename} />
      ) : (
        <span className="text-xs font-medium flex-1 overflow-hidden text-ellipsis whitespace-nowrap">{folder.title}</span>
      )}
      {/* Always in the row, only faded in on hover: the row never
       * changes shape. */}
      {!renaming && (
        <>
          <RowIconButton
            icon={<Plus size={13} strokeWidth={1.8} />}
            label="New writing in this project"
            className={menuOpen ? "opacity-100!" : ""}
            onClick={(e) => {
              stop(e);
              onNewWriting();
            }}
          />
          <RowIconButton
            icon={<EllipsisVertical size={13} strokeWidth={1.8} />}
            label="Project options"
            className={menuOpen ? "opacity-100!" : ""}
            onClick={(e) => {
              stop(e);
              onToggleMenu();
            }}
          />
        </>
      )}
      {menuOpen && (
        <DropdownMenu className="right-[4px]">
          <MenuRow
            icon={Plus}
            label="New writing"
            onClick={(e) => {
              stop(e);
              onNewWriting();
            }}
          />
          <MenuRow
            icon={Pencil}
            label="Rename"
            onClick={(e) => {
              stop(e);
              onStartRename();
            }}
          />
          <MenuRow
            icon={Can}
            label="Delete"
            onClick={(e) => {
              stop(e);
              onDelete();
            }}
          />
        </DropdownMenu>
      )}
    </div>
  );
}

/** The project's name, being edited: Enter or leaving it keeps it, Escape
 * keeps the old one. */
function FolderTitleInput({ initial, onDone }: { initial: string; onDone: (title: string) => void }) {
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
      value={value}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(value);
        else if (e.key === "Escape") finish(initial);
      }}
      onBlur={() => finish(value)}
      placeholder="Project name"
      className="text-xs font-medium flex-1 min-w-0 bg-transparent border-none outline-none p-0 text-[var(--text-primary)]"
    />
  );
}

/** An open project's writings and the space around them: a writing
 * dropped anywhere in it that isn't on a row goes in, at the end. Padded
 * below, so there is room to drop under the last writing. */
function FolderDropArea({ folderId, children }: { folderId: string; children: ReactNode }) {
  const { setNodeRef, isOver, active } = useDroppable({ id: areaDragId(folderId) });
  const highlight = isOver && !!active && !isFolderDragId(active.id);
  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col gap-[2px] pl-[14px] pb-[6px] rounded-sm ${highlight ? "bg-[var(--surface-hover)]" : ""}`}
    >
      {children}
    </div>
  );
}
