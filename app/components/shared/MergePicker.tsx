"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";

// Merging notes (artifacts/MERGE_SPEC.md): a note's menu → "Merge with…"
// turns its list into a picker. Rows are picked in the order they should
// read (1, 2, 3…), and the bar in the composer's place merges them. Shared
// by the notes panel and the Inbox.

export interface MergePicker {
  /** Picking at all. */
  active: boolean;
  /** What the picks are for: merging (in pick order) or exporting as
   * markdown (in list order, everything picked to begin with). */
  mode: "merge" | "export";
  /** Starts picking to export, with every note the list shows picked. */
  startExport: () => void;
  /** The ids picked, in order. */
  picked: string[];
  /** Starts picking, with this note first. */
  start: (id: string) => void;
  toggle: (id: string) => void;
  /** Picks every one of `ids` not yet picked, after those already picked,
   * in the order given. */
  pickAll: (ids: string[]) => void;
  /** Un-picks every one of `ids`. */
  unpickAll: (ids: string[]) => void;
  cancel: () => void;
  /** The notes the list shows now, in its order, for "Select all": the
   * list reports them, the bar reads them. */
  shown: string[];
  setShown: (ids: string[]) => void;
}

export function useMergePicker(): MergePicker {
  const [picked, setPicked] = useState<string[] | null>(null);
  const [mode, setMode] = useState<"merge" | "export">("merge");
  const [shown, setShownState] = useState<string[]>([]);
  const setShown = useCallback(
    (ids: string[]) => setShownState((prev) => (prev.length === ids.length && prev.every((id, i) => id === ids[i]) ? prev : ids)),
    []
  );
  return {
    shown,
    setShown,
    mode,
    active: picked !== null,
    picked: picked ?? [],
    start: (id) => {
      setMode("merge");
      setPicked([id]);
    },
    startExport: () => {
      setMode("export");
      setPicked([...shown]);
    },
    toggle: (id) => setPicked((p) => (p ? (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]) : p)),
    pickAll: (ids) => setPicked((p) => (p ? [...p, ...ids.filter((id) => !p.includes(id))] : p)),
    unpickAll: (ids) => setPicked((p) => (p ? p.filter((id) => !ids.includes(id)) : p)),
    cancel: () => setPicked(null),
  };
}

/** The list's side of "Select all": tells the picker which notes it shows. */
export function useReportShown(picker: MergePicker | undefined, ids: string[]) {
  const setShown = picker?.setShown;
  const key = ids.join(",");
  useEffect(() => {
    setShown?.(key ? key.split(",") : []);
  }, [setShown, key]);
}

/** What a row shows while picking, in its close box's place: an empty box,
 * or the note's place in the merge. */
export function PickMark({ order, check = false, className = "" }: { order: number | null; check?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={`shrink-0 size-[16px] rounded-[4px] border-[1.5px] flex items-center justify-center text-[10px] font-semibold tabular-nums leading-none ${
        order
          ? "bg-neutral-900 border-neutral-900 text-[var(--text-inverse)]"
          : "bg-[var(--color-neutral-0)] border-[var(--color-neutral-400)] text-transparent"
      } ${className}`}
    >
      {order ? (check ? <Check size={11} strokeWidth={3} /> : order) : ""}
    </span>
  );
}

/** The bar in the composer's place while picking: Merge and Cancel, and on
 * the right "Select all N" (every note the list shows, in its order, after
 * any already picked), which reads "Clear" once they're all picked.
 * Escape cancels. */
export function MergeBar({ picker, onMerge }: { picker: MergePicker; onMerge: (ids: string[]) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { cancel } = picker;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancel]);

  const n = picker.picked.length;
  const ids = picker.shown;
  const all = ids.length > 0 && ids.every((id) => picker.picked.includes(id));
  const merge = async () => {
    setBusy(true);
    setError(null);
    try {
      await onMerge(picker.picked);
      picker.cancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't merge the notes");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-t border-t-[var(--border-default)] pt-[14px] mt-[6px] flex flex-col gap-[8px]">
      <div className="text-xs text-[var(--text-muted)]">
        {n < 2 ? "Pick the notes to merge, in the order they should read." : `${n} notes, merged in the order shown.`}
      </div>
      {error && <div className="text-xs text-[var(--color-oxblood-500)]">{error}</div>}
      <div className="flex items-center gap-[8px]">
        <button
          type="button"
          onClick={merge}
          disabled={n < 2 || busy}
          className="h-[30px] px-[12px] rounded-[6px] border-none text-xs font-semibold bg-neutral-900 text-[var(--text-inverse)] cursor-pointer disabled:opacity-40 disabled:cursor-default"
        >
          {busy ? "Merging…" : n < 2 ? "Merge" : `Merge ${n} notes`}
        </button>
        <button
          type="button"
          onClick={picker.cancel}
          className="h-[30px] px-[10px] rounded-[6px] bg-transparent border-none text-xs font-medium text-[var(--text-secondary)] cursor-pointer hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          Cancel
        </button>
        <span className="flex-1" />
        {ids.length >= 2 && (
          <button
            type="button"
            onClick={() => (all ? picker.unpickAll(ids) : picker.pickAll(ids))}
            className="h-[30px] px-[10px] rounded-[6px] bg-transparent border-none text-xs font-medium text-[var(--text-secondary)] cursor-pointer hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            {all ? "Clear" : `Select all ${ids.length}`}
          </button>
        )}
      </div>
    </div>
  );
}

/** A row's pick state, for `NoteRow`'s `pick` prop. */
export function rowPick(picker: MergePicker | undefined, id: string) {
  if (!picker?.active) return undefined;
  const i = picker.picked.indexOf(id);
  return { order: i >= 0 ? i + 1 : null, check: picker.mode === "export", onToggle: () => picker.toggle(id) };
}

/** The bar in the composer's place while picking notes to export: every
 * note shown starts picked; Export saves the picked ones, in the list's
 * order, as one markdown file. Escape cancels. */
export function ExportBar({ picker, onExport }: { picker: MergePicker; onExport: (ids: string[]) => void }) {
  const { cancel } = picker;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancel]);

  const n = picker.picked.length;
  const ids = picker.shown;
  const all = ids.length > 0 && ids.every((id) => picker.picked.includes(id));
  // The list's order, then any picked notes the list no longer shows.
  const ordered = [...ids.filter((id) => picker.picked.includes(id)), ...picker.picked.filter((id) => !ids.includes(id))];

  return (
    <div className="border-t border-t-[var(--border-default)] pt-[14px] mt-[6px] flex flex-col gap-[8px]">
      <div className="text-xs text-[var(--text-muted)]">
        {n === 0 ? "Pick the notes to export." : `${n} ${n === 1 ? "note" : "notes"}, as one markdown file with their tags.`}
      </div>
      <div className="flex items-center gap-[8px]">
        <button
          type="button"
          onClick={() => {
            onExport(ordered);
            picker.cancel();
          }}
          disabled={n === 0}
          className="h-[30px] px-[12px] rounded-[6px] border-none text-xs font-semibold bg-neutral-900 text-[var(--text-inverse)] cursor-pointer disabled:opacity-40 disabled:cursor-default"
        >
          {n === 0 ? "Export" : `Export ${n} ${n === 1 ? "note" : "notes"}`}
        </button>
        <button
          type="button"
          onClick={picker.cancel}
          className="h-[30px] px-[10px] rounded-[6px] bg-transparent border-none text-xs font-medium text-[var(--text-secondary)] cursor-pointer hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          Cancel
        </button>
        <span className="flex-1" />
        {ids.length >= 1 && (
          <button
            type="button"
            onClick={() => (all ? picker.unpickAll(ids) : picker.pickAll(ids))}
            className="h-[30px] px-[10px] rounded-[6px] bg-transparent border-none text-xs font-medium text-[var(--text-secondary)] cursor-pointer hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            {all ? "Clear" : `Select all ${ids.length}`}
          </button>
        )}
      </div>
    </div>
  );
}

/** "Merged N notes · Undo", for a few seconds after a merge. */
export function useMergeToast(unmerge: (id: string) => Promise<void>) {
  const [toast, setToast] = useState<{ id: string; count: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const show = (id: string, count: number) => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ id, count });
    timer.current = setTimeout(() => setToast(null), 8000);
  };
  const element = toast ? (
    <div className="fixed bottom-[24px] left-[50%] -translate-x-1/2 z-[1000]">
      <div className="flex items-center gap-[12px] bg-[var(--surface-inverse)] text-white text-xs font-medium py-[8px] pl-[14px] pr-[8px] rounded-[6px] shadow-lg">
        <span>Merged {toast.count} notes</span>
        <button
          type="button"
          onClick={() => {
            const { id } = toast;
            setToast(null);
            unmerge(id).catch(() => {});
          }}
          className="bg-transparent border-none text-white text-xs font-semibold underline underline-offset-2 cursor-pointer px-[6px] py-[2px]"
        >
          Undo
        </button>
      </div>
    </div>
  ) : null;
  return { show, element };
}
