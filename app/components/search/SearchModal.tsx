"use client";

import { useEffect, useState, Fragment } from "react";
import { useRouter } from "next/navigation";
import { FileText, House, Inbox, Plus, Search, Telescope, type LucideIcon } from "lucide-react";
import type { SearchResult } from "@/lib/search";
import { useWritingOS } from "@/app/lib/writing-os/context";
import { recentRows } from "@/app/lib/writing-os/directory";
import { formatEdited } from "@/app/lib/writing-os/time";
import { flashBlock } from "@/app/lib/writing-os/flashBlock";

/** Splits `text` on case-insensitive occurrences of `query`, wrapping each
 * match in a <mark> — Notion-style highlighted search results. */
function Highlighted({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>;
  const re = new RegExp(`(${query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
  const parts = text.split(re);
  return (
    <>
      {parts.map((part, i) =>
        re.test(part) && part.toLowerCase() === query.trim().toLowerCase() ? (
          <mark key={i} className="bg-[var(--fill-highlight)] text-[var(--text-primary)] rounded-[2px]">
            {part}
          </mark>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      )}
    </>
  );
}

/** Where a result was found, on its row — so a brief or a note is never
 * mistaken for the draft. */
const WHERE_LABEL: Record<SearchResult["where"], string> = {
  title: "Title",
  brief: "Brief",
  draft: "Draft",
  note: "Note",
  research: "Research",
};

/** A place to go or a thing to do, offered before anything is typed. */
interface QuickItem {
  key: string;
  icon: LucideIcon;
  label: string;
  /** Quiet, at the row's end: a shortcut, a count, when it was edited. */
  hint?: string;
  run: () => void;
}

/**
 * The one way to get anywhere from anywhere (⌘K). Empty, it offers a new
 * writing, the inbox, home, and the last writings; typing searches
 * everything, those included.
 */
export function SearchModal({ onClose, onNewWriting }: { onClose: () => void; onNewWriting: () => void }) {
  const router = useRouter();
  const { openExpanded, projectsList, activeProjectId, feedDesc } = useWritingOS();
  const [query, setQueryState] = useState("");
  const [found, setFound] = useState<{ q: string; results: SearchResult[] }>({ q: "", results: [] });
  const [activeIndex, setActiveIndex] = useState(0);
  const setQuery = (next: string) => {
    setQueryState(next);
    setActiveIndex(0);
  };
  const q = query.trim();
  const loading = found.q !== q;

  useEffect(() => {
    if (!q) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: request.signal });
        setFound({ q, results: res.ok ? await res.json() : [] });
      } catch {
        // Typed on: the next search is already on its way.
      }
    }, 150);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [q]);

  const to = (href: string) => () => {
    router.push(href);
    onClose();
  };
  const untagged = feedDesc.filter((n) => n.tags.length === 0).length;
  const places: QuickItem[] = [
    {
      key: "new",
      icon: Plus,
      label: "New writing",
      hint: "⌃N",
      run: () => {
        onNewWriting();
        onClose();
      },
    },
    { key: "inbox", icon: Inbox, label: "Inbox", hint: untagged ? `${untagged} untagged` : undefined, run: to("/inbox") },
    { key: "home", icon: House, label: "Home", run: to("/") },
  ];
  // The writing that is open isn't somewhere to go.
  const recent = recentRows(projectsList.filter((p) => p.id !== activeProjectId), 5).map(
    (row): QuickItem => ({ key: row.id, icon: FileText, label: row.title, hint: formatEdited(row.edited), run: to(`/${row.project.slug}`) })
  );
  const quick = q ? places.filter((p) => p.label.toLowerCase().startsWith(q.toLowerCase())) : [...places, ...recent];
  const results = q ? found.results : [];
  const count = quick.length + results.length;

  // A note opens straight to itself (expanded state lives above the page,
  // so it survives the navigation); a draft match's `?at=` scrolls the
  // writing to its block and flashes it; a brief match's `?brief=` opens it
  // and flashes the block it's in; a note's block is flashed the same way.
  const go = (result: SearchResult) => {
    router.push(result.href);
    if (result.kind === "note" && result.noteId) {
      const id = result.noteId;
      openExpanded("note", id);
      flashBlock(() => document.querySelector(`[data-expanded-note="${CSS.escape(id)}"]`), { text: query.trim() });
    }
    if (result.kind === "research" && result.researchId) {
      const id = result.researchId;
      openExpanded("research", id);
      flashBlock(() => document.querySelector(`[data-expanded-research="${CSS.escape(id)}"]`), { text: query.trim() });
    }
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, count - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const result = results[activeIndex - quick.length];
      if (quick[activeIndex]) quick[activeIndex].run();
      else if (result) go(result);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center pt-[14vh] bg-[rgba(0,0,0,0.35)]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[560px] max-w-[90vw] max-h-[60vh] bg-[var(--surface-raised)] border border-[var(--border-default)] rounded-[10px] shadow-[0_8px_24px_rgba(0,0,0,0.15)] flex flex-col overflow-hidden"
      >
        <div className="flex items-center gap-[10px] px-[16px] py-[14px] border-b border-[var(--border-default)]">
          <Search size={16} className="text-[var(--text-muted)] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            aria-label="Search, or go to"
            placeholder="Search writings, notes and research"
            className="flex-1 bg-transparent border-none outline-none text-sm font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>

        <div className="flex-1 overflow-y-auto py-[6px]">
          {q && !loading && count === 0 && (
            <div className="px-[16px] py-[24px] text-xs font-medium text-[var(--text-muted)] text-center">
              No results for &ldquo;{query}&rdquo;
            </div>
          )}
          {quick.map((item, i) => (
            <Fragment key={item.key}>
              {!q && i === places.length && <div className="px-[16px] pt-[12px] pb-[4px] text-[11px] font-medium text-[var(--text-muted)]">Recent</div>}
              <button
                onClick={item.run}
                onMouseEnter={() => setActiveIndex(i)}
                className={`w-full flex items-center gap-[10px] px-[16px] py-[8px] text-left cursor-pointer border-none ${
                  i === activeIndex ? "bg-[rgba(0,0,0,0.05)]" : "bg-transparent"
                }`}
              >
                <item.icon size={15} strokeWidth={1.8} className="text-[var(--text-muted)] shrink-0" />
                <span className="flex-1 min-w-0 truncate text-[13px] font-medium text-[var(--text-primary)]">{item.label}</span>
                {item.hint && <span className="shrink-0 text-[11px] text-[var(--text-muted)]">{item.hint}</span>}
              </button>
            </Fragment>
          ))}
          {results.map((result, n) => {
            const i = quick.length + n;
            const Icon = result.kind === "note" ? Inbox : result.kind === "research" ? Telescope : FileText;
            return (
              <button
                key={`${result.where}-${result.projectSlug}-${result.noteId ?? result.researchId ?? result.blockId ?? ""}-${i}`}
                onClick={() => go(result)}
                onMouseEnter={() => setActiveIndex(i)}
                className={`w-full flex items-start gap-[10px] px-[16px] py-[10px] text-left cursor-pointer border-none ${
                  i === activeIndex ? "bg-[rgba(0,0,0,0.05)]" : "bg-transparent"
                }`}
              >
                <Icon size={15} className="text-[var(--text-muted)] shrink-0 mt-[2px]" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-[6px] min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      <Highlighted text={result.title} query={query} />
                    </div>
                    <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] border border-[var(--border-default)] rounded-[4px] px-[4px] py-[0]">
                      {WHERE_LABEL[result.where]}
                    </span>
                  </div>
                  <div className="text-[11px] font-medium text-[var(--text-muted)] mt-[2px] line-clamp-2">
                    <Highlighted text={result.snippet} query={query} />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
