import { NextRequest, NextResponse } from "next/server";
import { StoreError } from "@/lib/store";
import { dismissSuggestion, trashResearch, updateResearch } from "@/lib/vault/research";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const patch = await req.json();
  // A suggestion removed by the writer (decision 23), on its own.
  if (patch.dismiss !== undefined) {
    if (typeof patch.dismiss !== "string") return NextResponse.json({ error: "dismiss must be a suggestion id" }, { status: 400 });
    const research = await dismissSuggestion(id, patch.dismiss);
    if (!research) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json(research);
  }
  for (const field of ["brief", "body"] as const) {
    if (patch[field] !== undefined && !Array.isArray(patch[field])) {
      return NextResponse.json({ error: `${field} must be a block array` }, { status: 400 });
    }
  }
  for (const field of ["pinned", "resolved"] as const) {
    if (patch[field] !== undefined && typeof patch[field] !== "boolean") {
      return NextResponse.json({ error: `${field} must be a boolean` }, { status: 400 });
    }
  }
  if (patch.inserted !== undefined && patch.inserted !== null) {
    return NextResponse.json({ error: "inserted can only be cleared (null)" }, { status: 400 });
  }
  if (patch.settle !== undefined && typeof patch.settle !== "string") {
    return NextResponse.json({ error: "settle must be a follow-up id" }, { status: 400 });
  }
  try {
    const research = await updateResearch(id, {
      inserted: patch.inserted,
      settle: patch.settle,
      brief: patch.brief,
      body: patch.body,
      resolved: patch.resolved,
      pinned: patch.pinned,
      links: patch.links,
    });
    if (!research) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json(research);
  } catch (err) {
    if (err instanceof StoreError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ok = await trashResearch(id);
  if (!ok) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
