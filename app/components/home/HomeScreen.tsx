"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowDownAZ, ArrowUpDown, Can, Clock, FileText, FolderPlus, Plus, type LucideIcon } from "lucide-react";
import { DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { useWritingOS } from "@/app/lib/writing-os/context";
import { directoryRows, folderCrumbs, recentRows, type DirectoryRow, type Sort } from "@/app/lib/writing-os/directory";
import { projectDisplayTitle, type Folder, type Project } from "@/app/lib/writing-os/types";
import { ConfirmDialog } from "@/app/components/shared/ConfirmDialog";
import { TopBar, folderOfDropId } from "@/app/components/shell/TopBar";
import { useWorkspace } from "@/app/components/shell/Workspace";
import { DropdownMenu } from "@/app/components/shared/DropdownMenu";
import { MenuRow } from "@/app/components/shared/MenuRow";
import { Directory, writingOfDragId } from "@/app/components/home/Directory";

const heading = "m-0 font-sans text-xl font-semibold leading-tight text-[var(--text-primary)]";
const headingRow = "flex items-center justify-between gap-[12px] mb-[6px] mr-[-7px]";

/** An action at the end of a heading's line: an icon, named on hover. */
function HeadingButton({ icon: Icon, label, shortcut, onClick }: { icon: LucideIcon; label: string; shortcut?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      onClick={onClick}
      className="shrink-0 flex items-center justify-center w-[30px] h-[30px] rounded-[6px] border-none bg-transparent text-[var(--text-muted)] cursor-pointer transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
    >
      <Icon size={16} strokeWidth={1.7} />
    </button>
  );
}

/**
 * The home page: what was last worked on, then everything, like a file
 * browser. `?folder=` opens a folder, so Back works as it does anywhere.
 * `projects` and `folders` are the server's, shown until the app's own
 * lists (kept current as things change) have loaded.
 */
export function HomeScreen({ projects: firstProjects, folders: firstFolders }: { projects: Project[]; folders: Folder[] }) {
  const { projectsList, folders: liveFolders, projectsLoaded, createFolder, deleteFolder, fileProject, removeProjectFromList } = useWritingOS();
  const projects = projectsLoaded ? projectsList : firstProjects;
  const folders = projectsLoaded ? liveFolders : firstFolders;

  // A folder that is gone shows the top.
  const asked = useSearchParams().get("folder");
  const folder = folders.find((f) => f.id === asked) ?? null;
  const at = folder?.id ?? null;

  const [sort, setSort] = useState<Sort>("edited");
  const [sortOpen, setSortOpen] = useState(false);
  const { newWriting } = useWorkspace();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<DirectoryRow | null>(null);
  const rows = directoryRows(projects, folders, at, sort);

  const newFolder = async () => {
    const made = await createFolder(at ?? undefined);
    if (made) setRenaming(made.id);
  };
  const remove = (row: DirectoryRow) => {
    if (row.kind === "folder") return deleteFolder(row.id);
    const { slug } = row.project;
    fetch(`/api/projects/${slug}`, { method: "DELETE" })
      .then((res) => res.ok && removeProjectFromList(slug))
      .catch(() => {});
  };

  // Dragging a writing onto a folder, or onto a step of the breadcrumb. A
  // drag ends in a click on the row's link, which mustn't open it.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const justDragged = useRef(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const dragged = projects.find((p) => dragging && p.id === writingOfDragId(dragging));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setTimeout(() => (justDragged.current = false), 0);
    setDragging(null);
    const project = projects.find((p) => p.id === writingOfDragId(String(active.id)));
    if (!over || !project) return;
    const to = folderOfDropId(String(over.id));
    if (to !== (project.folder ?? null)) fileProject(project.slug, to);
  };

  const showRecent = !folder && projects.length > 0;
  const newWritingButton = <HeadingButton icon={Plus} label="New writing" shortcut="⌃N" onClick={newWriting} />;
  const pickSort = (next: Sort) => {
    setSort(next);
    setSortOpen(false);
  };

  return (
    <DndContext
      id="home"
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={({ active }) => {
        justDragged.current = true;
        setDragging(String(active.id));
      }}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        justDragged.current = false;
        setDragging(null);
      }}
    >
      <div className="h-full flex flex-col">
        <TopBar crumbs={folderCrumbs(folders, at)} />
        <main
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
          onClickCapture={(e) => {
            if (!justDragged.current) return;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <div className="max-w-[980px] mx-auto px-[42px] pt-[32px] pb-[160px]">
            {showRecent && (
              <section aria-labelledby="recent" className="mb-[40px]">
                <div className={headingRow}>
                  <h1 id="recent" className={heading}>
                    Recent
                  </h1>
                  {newWritingButton}
                </div>
                <Directory name="recent" rows={recentRows(projects, 3)} folders={folders} onRemove={setConfirming} showFolder />
              </section>
            )}

            <section aria-labelledby="directory">
              <div className={headingRow}>
                <h2 id="directory" className={`${heading} min-w-0 truncate`}>
                  {folder ? folder.title : "All"}
                </h2>
                <div className="shrink-0 flex items-center gap-[2px]">
                  <div className="relative">
                    <HeadingButton
                      icon={ArrowUpDown}
                      label={`Sorted ${sort === "title" ? "A to Z" : "by last edited"}`}
                      onClick={() => setSortOpen(!sortOpen)}
                    />
                    {sortOpen && (
                      <>
                        <div className="fixed inset-0 z-[9]" onClick={() => setSortOpen(false)} />
                        <DropdownMenu>
                          <MenuRow icon={Clock} label="Last edited" active={sort === "edited"} onClick={() => pickSort("edited")} />
                          <MenuRow icon={ArrowDownAZ} label="A to Z" active={sort === "title"} onClick={() => pickSort("title")} />
                        </DropdownMenu>
                      </>
                    )}
                  </div>
                  <HeadingButton icon={FolderPlus} label="New folder" onClick={() => void newFolder()} />
                  {!showRecent && newWritingButton}
                </div>
              </div>
              {rows.length === 0 && (
                <p className="m-0 py-[20px] text-sm text-[var(--text-secondary)]">
                  {folder ? "This folder is empty. Start a new writing here, or move one in from its ⋮ menu." : "Nothing here yet. Start a new writing."}
                </p>
              )}
              <Directory name="all" rows={rows} folders={folders} renaming={renaming} onRenaming={setRenaming} onRemove={setConfirming} />
            </section>

            {!folder && (
              <Link
                href="/trash"
                className="inline-flex items-center gap-[10px] mt-[22px] ml-[-10px] py-[8px] px-[10px] rounded-[6px] text-[13px] text-[var(--text-secondary)] no-underline hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              >
                <Can size={15} strokeWidth={1.8} />
                Trash
              </Link>
            )}
          </div>
        </main>
      </div>

      {/* What is being dragged, over everything: the row itself stays put. */}
      <DragOverlay dropAnimation={null}>
        {dragged && (
          <div className="w-fit max-w-[320px] flex items-center gap-[8px] h-[36px] px-[12px] rounded-[8px] border border-[var(--border-default)] bg-[var(--surface-raised)] shadow-[0_4px_12px_rgba(0,0,0,0.08)] text-sm font-medium text-[var(--text-primary)] cursor-grabbing">
            <FileText size={15} strokeWidth={1.7} className="shrink-0 text-[var(--text-muted)]" />
            <span className="truncate">{projectDisplayTitle(dragged)}</span>
          </div>
        )}
      </DragOverlay>

      {confirming && (
        <ConfirmDialog
          title={confirming.kind === "folder" ? "Delete folder?" : "Move to trash?"}
          message={
            confirming.kind === "folder"
              ? `"${confirming.title}" will be deleted. Everything in it is kept, and moves up a level.`
              : `"${projectDisplayTitle(confirming.project)}" will be moved to trash. You can restore it later.`
          }
          confirmLabel={confirming.kind === "folder" ? "Delete folder" : "Move to trash"}
          onConfirm={() => {
            remove(confirming);
            setConfirming(null);
          }}
          onCancel={() => setConfirming(null)}
        />
      )}
    </DndContext>
  );
}
