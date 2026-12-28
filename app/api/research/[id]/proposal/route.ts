import { NextRequest, NextResponse } from "next/server";
import { settleProposal } from "@/lib/vault/research";

// A later run's write-up (decision 11): { accept: true } puts it in place
// of the findings; { accept: false } discards it.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  if (typeof body.accept !== "boolean") return NextResponse.json({ error: "accept must be a boolean" }, { status: 400 });
  const research = await settleProposal(id, body.accept);
  if (!research) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(research);
}
