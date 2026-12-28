import { NextRequest, NextResponse } from "next/server";
import { reorderProjects } from "@/lib/vault/project";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const slugs = Array.isArray(body.slugs) ? body.slugs.filter((s: unknown) => typeof s === "string") : null;
  if (!slugs) return NextResponse.json({ error: "slugs required" }, { status: 400 });
  // `folder`: the sidebar project they land in, or null for none; left
  // out, each stays where it is filed.
  const folder = typeof body.folder === "string" || body.folder === null ? body.folder : undefined;
  await reorderProjects(slugs, folder);
  return NextResponse.json({ ok: true });
}
