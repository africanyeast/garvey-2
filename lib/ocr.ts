import { completeLogged } from "@/lib/ai/logged";
import type { CompleteImage } from "@/lib/ai/client";

const INSTRUCTION =
  "Transcribe all legible text visible in this image exactly as written, preserving " +
  "line breaks where they're meaningful. If no text is visible, reply with an empty string. " +
  "Reply with ONLY the transcribed text — no commentary, no markdown fences.";

/** The text in an image. `instructions` is the writer's own note about this
 * image ("this is handwritten"), sent after it on a retry. */
export async function transcribe(image: CompleteImage, instructions: string | undefined, signal: AbortSignal): Promise<string> {
  const text = await completeLogged("ocr", instructions ? `Read image: ${instructions}` : "Read image", {
    system: INSTRUCTION,
    prompt: instructions
      ? `Transcribe the text in this image.\n\nAdditional instructions from the user: ${instructions}`
      : "Transcribe the text in this image.",
    images: [image],
    // Transcription, not judgment: nothing here gains from reasoning depth.
    model: "claude-sonnet-5",
    effort: "low",
    thinking: false,
    signal,
  });
  return text.trim();
}
