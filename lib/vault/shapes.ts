import type { Thing } from "@/lib/store";
import { readOverrides } from "@/lib/plugins/writing-assist/switches";
import { formatRelative } from "./time";
import { parseBody } from "./blocks";
import { briefFromHeader, type Attachment, type BlockVariant, type Comment, type Note, type Project, type Research, type ResearchFollowup, type ResearchInsertion, type ResearchSuggestion, type ResearchRunStats, type ResearchStatus } from "@/app/lib/writing-os/types";
import { jobsIn } from "@/lib/plugins/jobs";
import { agentOfHeader } from "@/lib/plugins/writing-assist/agents";
import type { DraftPartialBlock } from "@/app/lib/writing-os/schema";

// Things, in the shapes the API routes return. Relationships are passed
// through as links; the client reads them with lib/store/links.ts.

const EPOCH = new Date(0).toISOString();

export function toProject(t: Thing): Project {
  const h = t.header as Record<string, unknown>;
  return {
    id: t.header.id,
    slug: h.slug as string,
    title: (h.title as string) ?? "",
    subtitle: (h.subtitle as string) ?? "",
    brief: briefFromHeader(h),
    attachments: Array.isArray(h.attachments) ? (h.attachments as Attachment[]) : [],
    status: (h.status as string) ?? "active",
    updatedAt: t.header.updated_at ?? EPOCH,
    createdAt: t.header.created_at ?? EPOCH,
    order: h.order as number | undefined,
    ...(typeof h.folder === "string" && h.folder ? { folder: h.folder } : {}),
    pluginOverrides: h.plugin_overrides && typeof h.plugin_overrides === "object" ? readOverrides(h.plugin_overrides) : undefined,
    ...(agentOfHeader(h) ? { agent: agentOfHeader(h) } : {}),
    ...(h.brief_reads && typeof h.brief_reads === "object" ? { briefReads: h.brief_reads as Project["briefReads"] } : {}),
  };
}

export function toNote(t: Thing): Note {
  return {
    id: t.header.id,
    body: parseBody(t.body),
    time: formatRelative(t.header.updated_at),
    resolved: (t.header.resolved as boolean) ?? false,
    pinned: (t.header.pinned as boolean) ?? false,
    attachments: (t.header.attachments as Attachment[]) ?? [],
    links: t.header.links,
    ...(Array.isArray(t.header.merged_from) && t.header.merged_from.length ? { merged: true } : {}),
  };
}

const RESEARCH_STATUSES: ResearchStatus[] = ["idle", "running", "done", "stopped", "failed"];

/** The follow-ups' insertions still marked, oldest first. An item saved
 * before follow-ups ran side by side holds one, without an id. */
export function insertionsOf(t: Thing): ResearchInsertion[] {
  const raw = t.header.inserted;
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : [];
  return list
    .filter((i): i is ResearchInsertion => !!i && typeof i.ask === "string" && Array.isArray(i.blocks))
    .map((i) => ({ ...i, id: typeof i.id === "string" ? i.id : "earlier" }));
}

/** A research item (artifacts/RESEARCH_SPEC.md): the brief is a header
 * field of block JSON, the findings are the body. */
export function toResearch(t: Thing): Research {
  const h = t.header;
  let status = RESEARCH_STATUSES.includes(h.status as ResearchStatus) ? (h.status as ResearchStatus) : "idle";
  // Marked running, but no run is going (the server restarted mid-run):
  // what it recorded is kept, so it reads as stopped.
  if (status === "running" && !jobsIn(h.id).length) status = "stopped";
  return {
    id: h.id,
    kind: "research",
    brief: typeof h.brief === "string" ? parseBody(h.brief) : parseBody(""),
    body: parseBody(t.body),
    time: formatRelative(h.updated_at),
    resolved: (h.resolved as boolean) ?? false,
    pinned: (h.pinned as boolean) ?? false,
    links: h.links,
    status,
    ...(typeof h.ran_at === "string" ? { ranAt: h.ran_at } : {}),
    ...(Array.isArray(h.findings) && h.findings.length ? { findings: h.findings.length } : {}),
    ...(h.run && typeof h.run === "object" ? { run: h.run as ResearchRunStats } : {}),
    ...(typeof h.error === "string" ? { error: h.error } : {}),
    ...(typeof h.proposal === "string" ? { proposal: parseBody(h.proposal) } : {}),
    ...(Array.isArray(h.followups) && h.followups.length ? { followups: h.followups as ResearchFollowup[] } : {}),
    ...(insertionsOf(t).length ? { inserted: insertionsOf(t) } : {}),
    ...(Array.isArray(h.suggestions) && h.suggestions.length ? { suggestions: h.suggestions as ResearchSuggestion[] } : {}),
  };
}

export function toComment(t: Thing): Comment {
  return {
    id: t.header.id,
    links: t.header.links,
    text: t.body.trim(),
    time: formatRelative(t.header.created_at),
    resolved: (t.header.resolved as boolean) ?? false,
  };
}

export function toVariant(t: Thing): BlockVariant {
  return {
    id: t.header.id,
    links: t.header.links,
    order: t.header.order as number,
    content: JSON.parse(t.body) as DraftPartialBlock,
  };
}

export const byId = <T extends { id: string }>(a: T, b: T) => a.id.localeCompare(b.id);
