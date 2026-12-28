import { NextRequest, NextResponse } from "next/server";
import { readUploadTranscoded, visionMimeTypeFor } from "@/lib/vault/uploads";
import { prepareImageForVision } from "@/lib/ai/image";
import { transcribe } from "@/lib/ocr";

export async function POST(req: NextRequest) {
  const body = await req.json();
  if (typeof body.storedName !== "string" || !body.storedName.trim()) {
    return NextResponse.json({ error: "storedName is required" }, { status: 400 });
  }

  const mimeType = visionMimeTypeFor(body.storedName);
  if (!mimeType) {
    return NextResponse.json({ error: "unsupported image type" }, { status: 400 });
  }

  let data: Buffer;
  try {
    data = await readUploadTranscoded(body.storedName);
  } catch {
    return NextResponse.json({ error: "upload not found" }, { status: 404 });
  }

  const image = await prepareImageForVision(data, mimeType);
  // Feedback is meant to be a short steering note ("this is handwritten"),
  // not arbitrary pasted content — capped defensively (mirrors the same cap
  // in `TranscriptionPanel`) so a large block landing in here some other way
  // can't derail the vision call's system prompt the way it did before this
  // existed.
  const instructions =
    typeof body.instructions === "string" && body.instructions.trim() ? body.instructions.trim().slice(0, 300) : undefined;
  try {
    return NextResponse.json({ text: await transcribe(image, instructions, req.signal) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Couldn't read the image" }, { status: 502 });
  }
}
