"use client";

import Link from "next/link";
import { formatEdited } from "@/app/lib/writing-os/time";
import { projectDisplayTitle, type Project } from "@/app/lib/writing-os/types";

/** A writing last worked on: its title, how it ends (where you stopped),
 * and when and where. */
export function RecentCard({ project, folder }: { project: Project; folder?: string }) {
  return (
    <Link
      href={`/${project.slug}`}
      className="min-w-0 min-h-[176px] flex flex-col gap-[8px] pt-[18px] px-[18px] pb-[14px] rounded-[12px] border border-[var(--border-default)] bg-[var(--surface-raised)] no-underline transition-colors hover:border-[var(--border-strong)]"
    >
      <span className="text-[15px] font-semibold leading-[1.35] text-[var(--text-primary)] line-clamp-2 break-words">{projectDisplayTitle(project)}</span>
      <span className="flex-1">
        {/* Four lines at most, the last four: held to the bottom, what
         * doesn't fit goes off the top. */}
        <span className="max-h-[84px] overflow-hidden flex flex-col justify-end text-[13px] leading-[21px] text-[var(--text-secondary)]">
          <span className="whitespace-pre-line break-words">{project.ending || "Nothing written yet"}</span>
        </span>
      </span>
      <span suppressHydrationWarning className="text-xs text-[var(--text-muted)] truncate">
        {formatEdited(Date.parse(project.updatedAt))}
        {folder ? ` in ${folder}` : ""}
      </span>
    </Link>
  );
}
