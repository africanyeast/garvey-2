import { NextRequest, NextResponse } from "next/server";
import { researchProgress, startResearchRun, stopResearchRun } from "@/lib/plugins/research";
import { vault } from "@/lib/vault/store";
import { liveResearch, updateResearch } from "@/lib/vault/research";
import { toResearch } from "@/lib/vault/shapes";

// A research item's runs (artifacts/RESEARCH_SPEC.md, Phase 2). POST starts
// one in the background; with { followup } it looks into just that question
// and inserts what it finds into the findings (Phase 3), side by side with
// any other follow-ups. GET is the live progress of every run going, with
// the item as it stands (a follow-up that ended while others go has
// already added to it); DELETE is Stop: ?run=<follow-up id> for one.

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // The brief as the editor has it, so a run never misses the last words
  // typed before Run (their own save may still be on its way).
  const body = await req.json().catch(() => ({}));
  if (Array.isArray(body.brief)) await updateResearch(id, { brief: body.brief });
  if (body.followup !== undefined && (typeof body.followup !== "string" || !body.followup.trim())) {
    return NextResponse.json({ error: "followup must be a question" }, { status: 400 });
  }
  const suggestion = typeof body.suggestion === "string" ? body.suggestion : undefined;
  const started = await startResearchRun(id, body.followup, suggestion);
  if (!started.ok) return NextResponse.json({ error: started.error }, { status: started.status ?? 400 });
  return NextResponse.json({ progress: researchProgress(id), ...(started.followup ? { followup: started.followup } : {}) }, { status: 202 });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const progress = researchProgress(id);
  const t = await liveResearch(await vault(), id);
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ progress, research: toResearch(t) });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const run = req.nextUrl.searchParams.get("run") ?? undefined;
  return NextResponse.json({ stopped: stopResearchRun(id, run) });
}
