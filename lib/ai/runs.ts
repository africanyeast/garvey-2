import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { newId } from "@/lib/store/id";
import type { CallUsage } from "./client";

// A log of every AI call: one JSON line each, in `.os/runs/<day>.jsonl`,
// with what it was, whether it worked, how long it took and what it cost.
// Kept for looking into a bad or expensive call by hand; the app itself
// never reads it back.

export interface Run {
  /** Which feature made the call: "synonyms", "ocr" or "research". */
  feature: string;
  ok: boolean;
  title?: string;
  error?: string;
  model: string;
  /** How long it took, in milliseconds. */
  ms: number;
  usage?: CallUsage;
  /** What a research run did (turns, searches, pages read). */
  output?: unknown;
}

/** `.os/runs`; the variable is for tests, which must never write to the real one. */
async function runsDir(): Promise<string> {
  return process.env.WRITING_OS_RUNS_DIR ?? path.join((await import("@/lib/vault/paths")).OS_DIR, "runs");
}

/** Logs a call. Returns its id. The short keys are the log's since the start. */
export async function recordRun(run: Run): Promise<string> {
  const id = newId();
  const at = new Date().toISOString();
  const u = run.usage;
  const line = {
    k: "r",
    id,
    at,
    p: run.feature,
    ...(run.title ? { ti: run.title.slice(0, 120) } : {}),
    ...(run.ok ? {} : { ok: 0 }),
    ...(run.error ? { e: run.error } : {}),
    m: run.model,
    ms: [0, Math.round(run.ms), u?.firstMs ?? null, u?.apiMs ?? null],
    ...(u ? { u: [u.input, u.cacheWrite, u.cacheRead, u.output, u.usd] } : {}),
    ...(run.output !== undefined ? { out: run.output } : {}),
  };
  const dir = await runsDir();
  await mkdir(dir, { recursive: true });
  await appendFile(path.join(dir, `${at.slice(0, 10)}.jsonl`), JSON.stringify(line) + "\n", "utf-8");
  return id;
}
