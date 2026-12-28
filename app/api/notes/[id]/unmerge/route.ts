import { NextRequest, NextResponse } from "next/server";
import { unmergeNote } from "@/lib/vault/merge";

/** Undoes a merge (MERGE_SPEC.md): the notes come back from Trash and the
 * merged note is deleted. Returns `{ restored }`. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await unmergeNote(id);
  if (!result) return NextResponse.json({ error: "not a merged note" }, { status: 404 });
  return NextResponse.json(result);
}
