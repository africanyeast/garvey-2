import { NextRequest, NextResponse } from "next/server";
import { getSource } from "@/lib/vault/sources";

// A source a research run read (artifacts/RESEARCH_SPEC.md, decision 7):
// where it came from, and the page's text, for a chip to show its passage in.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const source = await getSource(id);
  if (!source) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(source);
}
