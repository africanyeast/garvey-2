import { NextRequest, NextResponse } from "next/server";
import { deleteFolder, renameFolder } from "@/lib/vault/folders";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  if (typeof body.title !== "string") return NextResponse.json({ error: "title required" }, { status: 400 });
  const folder = await renameFolder(id, body.title);
  if (!folder) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(folder);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ok = await deleteFolder(id);
  if (!ok) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
