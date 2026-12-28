import { NextRequest, NextResponse } from "next/server";
import { reorderFolders } from "@/lib/vault/folders";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const ids = Array.isArray(body.ids) ? body.ids.filter((s: unknown) => typeof s === "string") : null;
  if (!ids) return NextResponse.json({ error: "ids required" }, { status: 400 });
  await reorderFolders(ids);
  return NextResponse.json({ ok: true });
}
