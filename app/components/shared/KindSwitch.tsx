"use client";

/** What a notes list shows: notes, or research items (RESEARCH_SPEC.md). */
export type ListKind = "note" | "research";

const LABEL: Record<ListKind, string> = { note: "Notes", research: "Research" };

/**
 * The "Notes | Research" switch at the top of the notes panel and the
 * Inbox. Research sits beside notes, tagged and listed the same way, so the
 * two share one list and this picks which. A small segmented control, kept
 * apart from the tab strip under it (Open / Untagged / Closed), which
 * works the same on both.
 */
export function KindSwitch({
  value,
  onChange,
  counts,
  variant = "segmented",
}: {
  value: ListKind;
  onChange: (k: ListKind) => void;
  counts?: Partial<Record<ListKind, number>>;
  /** "header": plain labels set in a panel header's own type, the current
   * one dark and the other muted, so the switch *is* the panel's title
   * rather than a second control stacked on the tab strip under it. */
  variant?: "segmented" | "header";
}) {
  if (variant === "header") {
    return (
      <div role="radiogroup" aria-label="Show" className="inline-flex items-center gap-[14px]">
        {(["note", "research"] as const).map((k) => {
          const active = k === value;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(k)}
              className={`bg-transparent border-none p-0 text-[13px] font-bold cursor-pointer transition-colors ${
                active ? "text-[var(--text-primary)]" : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
              }`}
            >
              {LABEL[k]}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div role="radiogroup" aria-label="Show" className="inline-flex shrink-0 p-[2px] rounded-[8px] bg-[var(--surface-hover)]">
      {(["note", "research"] as const).map((k) => {
        const active = k === value;
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(k)}
            className={`inline-flex items-baseline gap-[5px] border-none rounded-[6px] px-[10px] py-[3px] text-xs cursor-pointer transition-colors ${
              active
                ? "bg-[var(--color-neutral-0)] font-medium text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                : "bg-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
            }`}
          >
            {LABEL[k]}
            {counts?.[k] !== undefined && <span className="text-[11px] tabular-nums text-[var(--text-muted)]">{counts[k]}</span>}
          </button>
        );
      })}
    </div>
  );
}
