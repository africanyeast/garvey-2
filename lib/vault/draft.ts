import { liveProjectBySlug, vault } from "./store";
import { getVersion, recordVersion, sealLatest } from "./versions";
import type { DraftPartialBlock } from "@/app/lib/writing-os/schema";

// The draft is the body of its project's thing (the header is the brief).
// A brand-new project's draft reads as a single empty paragraph — no
// pre-seeded section heading; the user creates sections via the slash menu.

const parse = (body: string | undefined): DraftPartialBlock[] | null => {
  try {
    const blocks = JSON.parse(body ?? "");
    return Array.isArray(blocks) ? (blocks as DraftPartialBlock[]) : null;
  } catch {
    return null;
  }
};

export async function getDraft(slug: string): Promise<DraftPartialBlock[]> {
  const p = await liveProjectBySlug(await vault(), slug);
  return parse(p?.body) ?? [{ type: "paragraph" }];
}

/** Replaces the draft without touching the brief or `updated_at` (the
 * draft route bumps that separately via `touchProject`), and records it in
 * the writing's version history (`versions.ts`). */
export async function saveDraft(slug: string, blocks: DraftPartialBlock[], opts: { origin?: "restored" } = {}): Promise<void> {
  const store = await vault();
  const p = await liveProjectBySlug(store, slug);
  if (!p) throw new Error(`no project ${slug}`);
  const previous = parse(p.body) ?? undefined;
  await store.update(p.header.id, (t) => ({ ...t, body: JSON.stringify(blocks, null, 2) }), { touch: false });
  await recordVersion(p.header.id, blocks, { previous, origin: opts.origin });
}

/** Puts a past version back as the draft. What was there stays in the
 * history as its own version; the restore is a new one. Returns the
 * restored blocks, or null if there's no such version. */
export async function restoreVersion(slug: string, versionId: string): Promise<DraftPartialBlock[] | null> {
  const p = await liveProjectBySlug(await vault(), slug);
  if (!p) return null;
  const v = await getVersion(p.header.id, versionId);
  if (!v) return null;
  await sealLatest(p.header.id);
  await saveDraft(slug, v.blocks, { origin: "restored" });
  return v.blocks;
}
