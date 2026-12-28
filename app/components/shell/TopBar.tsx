"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Inbox, Plus, Search } from "lucide-react";
import { useDroppable } from "@dnd-kit/core";
import { useWritingOS } from "@/app/lib/writing-os/context";
import { useWorkspace } from "@/app/components/shell/Workspace";
import type { Crumb } from "@/app/lib/writing-os/directory";

/** Drop ids on the home page: a folder's row, or a step of the breadcrumb
 * (`null` for the top). */
export const folderDropId = (id: string) => `folder:${id}`;
export const crumbDropId = (id: string | null) => `crumb:${id ?? ""}`;
/** The folder a drop id stands for: null for the top. */
export const folderOfDropId = (dropId: string): string | null => dropId.slice(dropId.indexOf(":") + 1) || null;

const action =
  "flex items-center gap-[7px] h-[32px] px-[10px] rounded-[6px] border-none bg-transparent text-[13px] text-[var(--text-secondary)] no-underline cursor-pointer whitespace-nowrap hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] aria-[current=page]:bg-[var(--surface-hover)] aria-[current=page]:text-[var(--text-primary)]";
// The bar shares its row with the notes panel, so labels go by its own width.
const label = "hidden @[560px]:inline";

/** The bar at the top of every screen: where you are on the left, and on
 * the right what you can always do. */
export function TopBar({ crumbs = [] }: { crumbs?: Crumb[] }) {
  const pathname = usePathname();
  const { feedDesc } = useWritingOS();
  const { openSearch, newWriting } = useWorkspace();
  const untagged = feedDesc.filter((n) => n.tags.length === 0).length;

  return (
    <header className="@container shrink-0">
      <div className="h-[52px] pl-[20px] pr-[14px] flex items-center justify-between gap-[12px]">
        <nav aria-label="Where you are" className="min-w-0 flex-1 flex items-center gap-[2px] text-[13px] text-[var(--text-muted)]">
          <CrumbLink id={null} href="/" current={pathname === "/" && !crumbs.length} className="shrink-0 font-bold text-[var(--text-primary)] ml-[-6px]">
            Garvey
          </CrumbLink>
          {crumbs.map((c, i) => (
            <span key={c.id} className="min-w-0 flex items-center gap-[2px]">
              <ChevronRight size={13} strokeWidth={1.8} className="shrink-0" />
              <CrumbLink id={c.id} href={c.href} current={pathname === "/" && i === crumbs.length - 1} className="text-[var(--text-secondary)]">
                {c.label}
              </CrumbLink>
            </span>
          ))}
        </nav>
        <div className="flex items-center gap-[2px] shrink-0">
          <button type="button" onClick={openSearch} title="Search (⌘K)" aria-label="Search" className={action}>
            <Search size={15} strokeWidth={1.8} />
            <span className={label}>Search</span>
          </button>
          <Link href="/inbox" title="Inbox" aria-label={`Inbox, ${untagged} untagged`} aria-current={pathname === "/inbox" ? "page" : undefined} className={action}>
            <Inbox size={15} strokeWidth={1.8} />
            <span className={label}>Inbox</span>
            {untagged > 0 && <span className="text-[var(--text-muted)] tabular-nums">{untagged}</span>}
          </Link>
          <button type="button" onClick={newWriting} title="New writing (⌃N)" aria-label="New writing" className={`${action} font-semibold text-[var(--text-primary)]!`}>
            <Plus size={15} strokeWidth={1.8} />
            <span className={label}>New writing</span>
          </button>
        </div>
      </div>
    </header>
  );
}

/** One step of the breadcrumb. On the home page a writing can be dropped
 * on it, to move it there. */
function CrumbLink({ id, href, current, className, children }: { id: string | null; href: string; current: boolean; className: string; children: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: crumbDropId(id) });
  return (
    <Link
      ref={setNodeRef}
      href={href}
      aria-current={current ? "page" : undefined}
      className={`min-w-0 truncate py-[5px] px-[6px] rounded-[6px] no-underline hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] ${isOver ? "shadow-[inset_0_0_0_1.5px_var(--text-link)]" : ""} ${className}`}
    >
      {children}
    </Link>
  );
}
