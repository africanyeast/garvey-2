"use client";

import { useEffect, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { renderInline } from "@/app/components/shared/BlockTextPreview";
import { formatRelativeClient } from "@/app/lib/writing-os/time";
import type { DraftPartialBlock } from "@/app/lib/writing-os/schema";
import type { VersionFile, VersionMeta } from "@/lib/vault/versions";

/**
 * A writing's version history (lib/vault/versions.ts): its versions,
 * newest first, beside the picked one's text. Restoring puts that text
 * back as the draft; what was there stays in the list as its own version,
 * so nothing is lost by restoring.
 */

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** A version's text, block by block, read-only. */
function Blocks({ blocks, depth = 0 }: { blocks: DraftPartialBlock[]; depth?: number }): ReactNode {
  return blocks.map((block, i) => {
    const b = block as { type?: string; content?: unknown; children?: DraftPartialBlock[]; props?: { level?: number; title?: string } };
    const key = `${depth}-${i}`;
    const inline = renderInline(b.content, key);
    const children = b.children?.length ? (
      <div className={b.type === "section" ? "" : "pl-[18px]"}>
        <Blocks blocks={b.children} depth={depth + 1} />
      </div>
    ) : null;
    if (b.type === "divider") return <hr key={key} className="my-[14px] border-[var(--border-default)]" />;
    if (b.type === "section" || b.type === "heading") {
      const big = b.type === "section" || (b.props?.level ?? 1) === 1;
      return (
        <div key={key}>
          <div className={`font-semibold text-[var(--text-primary)] ${big ? "text-[20px] mt-[22px]" : "text-[16px] mt-[16px]"} mb-[8px]`}>{inline}</div>
          {children}
        </div>
      );
    }
    const marker =
      b.type === "bulletListItem" ? "• " : b.type === "numberedListItem" ? "– " : b.type === "checkListItem" ? "☐ " : "";
    return (
      <div key={key}>
        <p
          className={`m-0 mb-[10px] text-[15px] leading-[1.6] text-[var(--text-primary)] whitespace-pre-wrap break-words ${
            b.type === "quote" ? "border-l-2 border-[var(--border-strong)] pl-[12px] italic" : ""
          } ${b.type === "codeBlock" ? "font-mono text-[13px]" : ""}`}
        >
          {marker}
          {inline.length ? inline : <span>&nbsp;</span>}
        </p>
        {children}
      </div>
    );
  });
}

export function VersionHistory({
  slug,
  onRestore,
  onClose,
}: {
  slug: string;
  /** Called with the restored blocks once the server has restored them. */
  onRestore: (blocks: DraftPartialBlock[], updatedAt: string | null) => void;
  onClose: () => void;
}) {
  const [versions, setVersions] = useState<VersionMeta[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [shown, setShown] = useState<VersionFile | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    fetch(`/api/projects/${slug}/versions`)
      .then((res) => (res.ok ? res.json() : []))
      .then((list: VersionMeta[]) => {
        setVersions(list);
        setPicked(list[0]?.id ?? null);
      })
      .catch(() => setVersions([]));
  }, [slug]);

  useEffect(() => {
    if (!picked) return;
    let live = true;
    fetch(`/api/projects/${slug}/versions/${picked}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((v: VersionFile | null) => live && setShown(v))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [slug, picked]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const restore = () => {
    if (!picked || restoring) return;
    setRestoring(true);
    fetch(`/api/projects/${slug}/versions/${picked}`, { method: "POST" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { blocks: DraftPartialBlock[]; updatedAt: string | null } | null) => {
        if (body) onRestore(body.blocks, body.updatedAt);
      })
      .finally(() => setRestoring(false));
  };

  const current = versions?.[0]?.id;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[rgba(0,0,0,0.35)] p-[16px]" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[980px] h-[min(760px,90vh)] flex flex-col bg-[var(--surface-raised)] border border-[var(--border-default)] rounded-[12px] shadow-[0_8px_24px_rgba(0,0,0,0.15)] overflow-hidden"
      >
        <div className="flex items-center gap-[10px] px-[18px] py-[12px] border-b border-[var(--border-default)]">
          <div className="flex-1 text-sm font-bold text-[var(--text-primary)]">Version history</div>
          {picked && picked !== current && (
            <button
              onClick={restore}
              disabled={restoring || !shown}
              className="text-xs font-semibold text-[var(--surface-raised)] bg-[var(--text-primary)] border-none rounded-md py-[7px] px-[12px] cursor-pointer disabled:opacity-50"
            >
              {restoring ? "Restoring…" : "Restore this version"}
            </button>
          )}
          <button onClick={onClose} aria-label="Close" className="flex items-center justify-center w-[28px] h-[28px] border-none rounded-[6px] bg-transparent text-[var(--text-muted)] hover:bg-[var(--surface-hover)] cursor-pointer">
            <X size={16} strokeWidth={1.7} />
          </button>
        </div>
        <div className="flex-1 min-h-0 flex flex-col-reverse md:flex-row">
          <div className="md:w-[260px] shrink-0 max-h-[35%] md:max-h-none overflow-y-auto border-t md:border-t-0 md:border-r border-[var(--border-default)] py-[6px]">
            {versions === null ? (
              <div className="text-xs text-[var(--text-muted)] px-[16px] py-[10px]">Loading…</div>
            ) : versions.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)] px-[16px] py-[10px] leading-[1.5]">No versions yet. One is kept as you write, from now on.</div>
            ) : (
              versions.map((v) => {
                const tag = v.id === current ? "Current" : v.origin === "restored" ? "Restored" : v.origin === "original" ? "Before history" : "";
                return (
                  <button
                    key={v.id}
                    onClick={() => setPicked(v.id)}
                    className={`w-full text-left border-none cursor-pointer px-[16px] py-[8px] ${
                      v.id === picked ? "bg-[var(--surface-hover)]" : "bg-transparent hover:bg-[var(--surface-hover)]"
                    }`}
                  >
                    <div className="flex items-baseline gap-[6px]">
                      <span className="flex-1 text-[13px] font-medium text-[var(--text-primary)]">{when(v.at)}</span>
                      {tag && <span className="text-[11px] text-[var(--text-muted)]">{tag}</span>}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] tabular-nums">
                      {formatRelativeClient(v.at)} · {v.words.toLocaleString()} words
                    </div>
                  </button>
                );
              })
            )}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-[28px] py-[20px]">
            {shown && shown.id === picked ? <Blocks blocks={shown.blocks} /> : picked ? <div className="text-xs text-[var(--text-muted)]">Loading…</div> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
