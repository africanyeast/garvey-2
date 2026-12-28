import { NextRequest, NextResponse } from "next/server";
import { createFolder, listFolders } from "@/lib/vault/folders";

export async function GET() {
  return NextResponse.json(await listFolders());
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const folder = await createFolder(typeof body.title === "string" ? body.title : "", typeof body.parent === "string" ? body.parent : undefined);
  return NextResponse.json(folder, { status: 201 });
}
