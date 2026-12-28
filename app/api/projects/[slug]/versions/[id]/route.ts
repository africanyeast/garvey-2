import { NextRequest, NextResponse } from "next/server";
import { getProject, touchProject } from "@/lib/vault/project";
import { restoreVersion } from "@/lib/vault/draft";
import { getVersion } from "@/lib/vault/versions";

type Params = { params: Promise<{ slug: string; id: string }> };

/** One version, with its blocks. */
export async function GET(_req: NextRequest, { params }: Params) {
  const { slug, id } = await params;
  const project = await getProject(slug);
  const version = project ? await getVersion(project.id, id) : null;
  if (!version) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(version);
}

/** Restores it as the draft; returns the restored blocks. */
export async function POST(_req: NextRequest, { params }: Params) {
  const { slug, id } = await params;
  const blocks = await restoreVersion(slug, id);
  if (!blocks) return NextResponse.json({ error: "not found" }, { status: 404 });
  const updatedAt = await touchProject(slug);
  return NextResponse.json({ blocks, updatedAt });
}
