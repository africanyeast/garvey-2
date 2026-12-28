import { NextRequest, NextResponse } from "next/server";
import { StoreError } from "@/lib/store";
import { createResearch, listResearch } from "@/lib/vault/research";

// Every research item (artifacts/RESEARCH_SPEC.md), in a project or in the
// Inbox, the way /api/notes lists every note.
export async function GET() {
  return NextResponse.json(await listResearch());
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  if (body.brief !== undefined && !Array.isArray(body.brief)) {
    return NextResponse.json({ error: "brief must be a block array" }, { status: 400 });
  }
  try {
    const research = await createResearch({ brief: body.brief, links: body.links });
    return NextResponse.json(research, { status: 201 });
  } catch (err) {
    if (err instanceof StoreError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
}
