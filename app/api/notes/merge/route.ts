import { NextRequest, NextResponse } from "next/server";
import { StoreError } from "@/lib/store";
import { mergeNotes } from "@/lib/vault/merge";

/** Merges notes, in the order given, into a new note (MERGE_SPEC.md):
 * `{ notes: id[] }`. Returns `{ note, merged }`; the notes merged are in
 * Trash. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  if (!Array.isArray(body.notes)) return NextResponse.json({ error: "notes are required" }, { status: 400 });
  try {
    return NextResponse.json(await mergeNotes({ notes: body.notes.filter((x: unknown) => typeof x === "string") }));
  } catch (err) {
    if (err instanceof StoreError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
}
