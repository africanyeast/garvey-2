"use client";

import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";

/**
 * The single row primitive behind every app-styled dropdown/menu — the
 * selection formatting toolbar's Bold/Italic/Link/Comment rows and the
 * document header's Preview/Copy/Duplicate/Shortcuts rows. One component
 * means the two menus can only ever look identical, not "close": same icon
 * size, gap, padding, and hover fill everywhere a row like this appears.
 */
export function MenuRow({
  icon: Icon,
  label,
  onClick,
  active = false,
  shortcut,
  trailing,
  indent = false,
}: {
  icon: LucideIcon;
  label: string;
  onClick: (e: MouseEvent) => void;
  active?: boolean;
  shortcut?: string;
  /** Drawn at the row's end, after the shortcut (a chevron, say). */
  trailing?: ReactNode;
  /** A row nested under the one above it, as a submenu's options. */
  indent?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-[8px] w-full text-left text-xs font-medium py-[7px] ${indent ? "pl-[22px] pr-[10px]" : "px-[10px]"} rounded-[4px] cursor-pointer bg-transparent border-none hover:bg-[var(--surface-hover)] ${
        active ? "text-[var(--text-link)]" : "text-[var(--text-primary)]"
      }`}
    >
      <Icon size={13} strokeWidth={1.8} />
      <span className="flex-1">{label}</span>
      {shortcut && <span className="text-[var(--text-muted)] font-normal">{shortcut}</span>}
      {trailing}
    </button>
  );
}

const FLYOUT_WIDTH = 180;

/** A MenuRow whose options fly out beside it on hover (or on click),
 * Notion-style: to the right, or to the left when there isn't room.
 * `value` is the current choice, shown muted before the chevron. Picking
 * any option shuts it. */
export function MenuFlyoutRow({
  icon,
  label,
  value,
  children,
}: {
  icon: LucideIcon;
  label: string;
  value?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<"left" | "right">("right");
  const rowRef = useRef<HTMLDivElement>(null);
  const show = () => {
    const r = rowRef.current?.getBoundingClientRect();
    if (r) setSide(r.right + FLYOUT_WIDTH + 8 > window.innerWidth ? "left" : "right");
    setOpen(true);
  };
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keep = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  useEffect(() => keep, []);
  return (
    <div
      ref={rowRef}
      className="relative"
      onMouseEnter={() => {
        keep();
        show();
      }}
      // A short grace period, so crossing the gap to the options doesn't
      // shut them.
      onMouseLeave={() => {
        keep();
        closeTimer.current = setTimeout(() => setOpen(false), 150);
      }}
    >
      <MenuRow
        icon={icon}
        label={label}
        shortcut={value}
        trailing={<ChevronRight size={12} strokeWidth={1.8} className="text-[var(--text-muted)]" />}
        onClick={(e) => {
          e.stopPropagation();
          if (open) setOpen(false);
          else show();
        }}
      />
      {open && (
        <div
          role="menu"
          onClick={() => setOpen(false)}
          style={{ width: FLYOUT_WIDTH }}
          className={`absolute top-[-4px] z-[11] flex flex-col ${side === "right" ? "left-full ml-[4px]" : "right-full mr-[4px]"} bg-[var(--surface-raised)] border border-[var(--border-default)] rounded-[8px] shadow-[0_4px_12px_rgba(0,0,0,0.08)] p-[4px]`}
        >
          {children}
        </div>
      )}
    </div>
  );
}
