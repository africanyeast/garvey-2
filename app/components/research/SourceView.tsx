"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import { locatePassage } from "@/app/lib/writing-os/passage";

interface Source {
  id: string;
  url: string;
  title: string;
  site: string;
  accessedAt: string;
  text: string;
}

/**
 * A source, opened from a citation chip (artifacts/RESEARCH_SPEC.md,
 * decision 8): where it's from, a link to the page, and the page's text as
 * it was read, scrolled to the cited passage, which is highlighted.
 */
export function SourceView({ sourceId, quote, onClose }: { sourceId: string; quote: string; onClose: () => void }) {
  const [source, setSource] = useState<Source | null>(null);
  const [failed, setFailed] = useState(false);
  const mark = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/sources/${sourceId}`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((s: Source) => live && setSource(s))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [sourceId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const at = source ? locatePassage(source.text, quote) : null;
  useEffect(() => {
    mark.current?.scrollIntoView({ block: "center" });
  }, [source]);

  const accessed = source ? new Date(source.accessedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--surface-overlay)] p-[16px]" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={source?.title || "Source"}
        className="flex flex-col w-full max-w-[720px] max-h-[85vh] bg-[var(--surface-raised)] border border-[var(--border-default)] rounded-[10px] shadow-[0_8px_24px_rgba(0,0,0,0.15)]"
      >
        <div className="flex items-start gap-[12px] px-[20px] pt-[16px] pb-[12px] border-b border-b-[var(--border-default)]">
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-bold text-[var(--text-primary)] leading-snug">{source?.title || (failed ? "Source not found" : "Loading…")}</div>
            {source && (
              <div className="mt-[2px] text-xs font-medium text-[var(--text-muted)]">
                {source.site} · read {accessed}
              </div>
            )}
          </div>
          {source && (
            <a
              href={source.url}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 inline-flex items-center gap-[4px] text-xs font-semibold text-[var(--text-link)] hover:text-[var(--text-link-hover)] no-underline mt-[2px]"
            >
              Open page <ExternalLink size={12} />
            </a>
          )}
          <button onClick={onClose} aria-label="Close" className="shrink-0 bg-transparent border-none p-[2px] cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]">
            <X size={16} />
          </button>
        </div>
        {quote && (
          <div className="px-[20px] py-[12px] border-b border-b-[var(--border-default)] text-[14px] leading-[1.6] text-[var(--text-primary)]">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] mr-[8px]">Passage</span>“{quote}”
            {source && !at && <span className="block mt-[4px] text-xs text-[var(--text-muted)]">Couldn&apos;t find it in the saved text to show it in place.</span>}
          </div>
        )}
        <div className="overflow-y-auto px-[20px] py-[14px] text-[14px] leading-[1.7] text-[var(--text-secondary)] whitespace-pre-wrap">
          {source &&
            (at ? (
              <>
                {source.text.slice(0, at[0])}
                <mark ref={mark} className="wos-source-passage text-[var(--text-primary)]">
                  {source.text.slice(at[0], at[1])}
                </mark>
                {source.text.slice(at[1])}
              </>
            ) : (
              source.text
            ))}
        </div>
      </div>
    </div>
  );
}
