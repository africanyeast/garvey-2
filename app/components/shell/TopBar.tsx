"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Inbox, Search } from "lucide-react";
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
  "flex items-center justify-center gap-[6px] h-[30px] min-w-[30px] px-[7px] rounded-[6px] border-none bg-transparent text-xs text-[var(--text-muted)] no-underline cursor-pointer transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] aria-[current=page]:text-[var(--text-primary)]";
/** The screens that aren't a writing. */
const PLACES = ["/", "/inbox", "/trash"];

/** The bar at the top of every screen: where you are, and the way to
 * anywhere else (⌘K, `SearchModal`). In a writing that is all there is;
 * elsewhere the inbox is beside it, with how much is waiting in it. */
export function TopBar({ crumbs = [] }: { crumbs?: Crumb[] }) {
  const pathname = usePathname();
  const { feedDesc } = useWritingOS();
  const { openSearch } = useWorkspace();
  const untagged = feedDesc.filter((n) => n.tags.length === 0).length;

  return (
    <header className="shrink-0">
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
          <button type="button" onClick={openSearch} title="Search and go to (⌘K)" aria-label="Search and go to" className={action}>
            <Search size={16} strokeWidth={1.7} />
          </button>
          {PLACES.includes(pathname) && (
            <Link href="/inbox" title="Inbox" aria-label={`Inbox, ${untagged} untagged`} aria-current={pathname === "/inbox" ? "page" : undefined} className={action}>
              <Inbox size={16} strokeWidth={1.7} />
              {untagged > 0 && <span className="tabular-nums">{untagged}</span>}
            </Link>
          )}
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
