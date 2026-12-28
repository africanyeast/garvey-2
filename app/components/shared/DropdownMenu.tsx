"use client";

import type { CSSProperties, ReactNode } from "react";

/**
 * The single dropdown-menu shell behind every app-styled popover of
 * MenuRows — the document header's Preview/Copy/Duplicate/Shortcuts menu
 * and the sidebar project row's own menu both render inside this, so they
 * can only ever look identical.
 */
export function DropdownMenu({
  children,
  className = "",
  at,
}: {
  children: ReactNode;
  className?: string;
  /** Viewport position, for a menu pinned (fixed) beside its button
   * rather than hung under it — so a scroll box doesn't clip it. */
  at?: { top: number; left: number };
}) {
  const style: CSSProperties | undefined = at ? { top: at.top, left: at.left } : undefined;
  return (
    <div
      style={style}
      className={`${at ? "fixed z-[60]" : "absolute top-[32px] right-[0] z-[10]"} flex flex-col w-[180px] bg-[var(--surface-raised)] border border-[var(--border-default)] rounded-[8px] shadow-[0_4px_12px_rgba(0,0,0,0.08)] p-[4px] ${className}`}
    >
      {children}
    </div>
  );
}
