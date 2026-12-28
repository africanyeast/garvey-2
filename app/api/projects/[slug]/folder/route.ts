import { NextRequest, NextResponse } from "next/server";
import { fileProject } from "@/lib/vault/project";

/** Files a writing in a folder, or with `folder: null` takes it out. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const body = await req.json().catch(() => ({}));
  if (body.folder !== null && typeof body.folder !== "string") {
    return NextResponse.json({ error: "folder must be a folder's id, or null" }, { status: 400 });
  }
  if (!(await fileProject(slug, body.folder))) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
