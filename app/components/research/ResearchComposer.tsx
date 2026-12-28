"use client";

import { useState } from "react";
import { useWritingOS, type NoteScope } from "@/app/lib/writing-os/context";
import { parseMarkdownToBlocks } from "@/app/lib/writing-os/parseMarkdown";
import type { MentionTarget } from "@/app/lib/writing-os/mentions";
import { IntentComposer } from "@/app/components/shared/IntentComposer";

const PLACEHOLDER = "What to research, and why. @ to tag";

/**
 * Where the note composer sits under a notes list, research has this: the
 * same box, for a brief. Sending it saves the research item, tagged for
 * `scope` as a note sent there would be, and runs it; the item shows in the
 * list above as running, and opens like any other.
 */
export function ResearchComposer({ scope, mentionTargets }: { scope: NoteScope; mentionTargets: MentionTarget[] }) {
  // The brief being written lives in context per scope (and is saved in
  // the browser), so switching to Notes, another page, or reloading keeps it.
  const { createResearch, runResearch, researchDraft, setResearchDraft, clearResearchDraft } = useWritingOS();
  const draft = researchDraft(scope);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setDraft = (patch: Partial<typeof draft>) => setResearchDraft(scope, patch);

  const submit = async () => {
    const raw = draft.text.trim();
    if (!raw || sending) return;
    setSending(true);
    setError(null);
    const created = await createResearch(scope, parseMarkdownToBlocks(raw), draft.links);
    if (!created) {
      setSending(false);
      setError("Couldn't save the brief. Try again.");
      return;
    }
    clearResearchDraft(scope);
    const why = await runResearch(created.id);
    setSending(false);
    if (why) setError(`Saved, but it couldn't run: ${why}`);
  };

  return (
    <div>
      <IntentComposer
        value={draft.text}
        onChange={(text) => setDraft({ text })}
        links={draft.links}
        onLinksChange={(links) => setDraft({ links })}
        onSubmit={() => void submit()}
        placeholder={PLACEHOLDER}
        mentionTargets={mentionTargets}
        expandable
        expandLabel="Research"
        submitLabel="Research"
        disabled={sending}
      />
      {error && <div className="mt-[6px] text-xs leading-[1.5] text-[var(--text-secondary)]">{error}</div>}
    </div>
  );
}
