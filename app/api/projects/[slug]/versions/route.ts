import { NextRequest, NextResponse } from "next/server";
import { getProject } from "@/lib/vault/project";
import { listVersions } from "@/lib/vault/versions";

/** The writing's version history, newest first (no blocks). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = await getProject(slug);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(await listVersions(project.id));
}
