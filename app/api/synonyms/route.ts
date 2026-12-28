import { NextRequest, NextResponse } from "next/server";
import { suggestWords } from "@/lib/synonyms";

/** Words for `selection`, or for what `instruction` describes; `block` is
 * the text of the block they're for. Stops when the client goes away. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const selection = str(body.selection, 2000);
  const request = str(body.instruction, 2000);
  if (!selection && !request) return NextResponse.json({ error: "selection or instruction is required" }, { status: 400 });
  try {
    const suggestions = await suggestWords({ selection, request, block: str(body.block, 20000) }, req.signal);
    return NextResponse.json({ suggestions });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Couldn't suggest words" }, { status: 502 });
  }
}
