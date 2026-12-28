import { complete, type CallUsage, type CompleteOptions } from "./client";
import { recordRun } from "./runs";

/** `complete`, with the call logged however it ends (see `runs.ts`). */
export async function completeLogged(feature: string, title: string, options: CompleteOptions): Promise<string> {
  const started = performance.now();
  let usage: CallUsage | undefined;
  let error: string | undefined;
  try {
    return await complete({ ...options, onUsage: (u) => (usage = u) });
  } catch (err) {
    error = err instanceof Error ? err.message : "The call failed";
    throw err;
  } finally {
    await recordRun({ feature, title, ok: !error, error, model: options.model, ms: performance.now() - started, usage }).catch(() => {});
  }
}
