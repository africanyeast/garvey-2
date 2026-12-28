// Background runs (artifacts/RESEARCH_SPEC.md): a plugin run that goes on
// after the request that started it has answered, with live progress and a
// Stop. In memory only, on globalThis so dev-mode module reloads share it;
// a server restart ends every run (what a run saved as it went is kept).
// Imports nothing, so anything may read it.

export interface JobProgress {
  /** What it is doing now, in a few words. */
  activity: string;
  findings: number;
  tokens: number;
  /** A research follow-up's question, for the live line. */
  followup?: string;
}

interface Job {
  key: string;
  startedAt: number;
  abort: AbortController;
  progress: JobProgress;
}

const g = globalThis as { __writingOsJobs?: Map<string, Job> };
const jobs = (g.__writingOsJobs ??= new Map());

/** Whether a run is going for `key` (one research item: its id). */
export function isRunning(key: string): boolean {
  return jobs.has(key);
}

/** The runs going under `group`: the job keyed `group` itself, and any
 * keyed `group:<something>` (a research item's side-by-side follow-ups). */
export function jobsIn(group: string): { key: string; progress: JobProgress }[] {
  return [...jobs.values()]
    .filter((j) => j.key === group || j.key.startsWith(`${group}:`))
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((j) => ({ key: j.key, progress: j.progress }));
}

export function jobProgress(key: string): JobProgress | null {
  return jobs.get(key)?.progress ?? null;
}

/**
 * Starts `work` in the background under `key`, unless a run is already
 * going for it (one per key, decision 14): false then. `work` gets a
 * signal that Stop aborts and a way to report progress; the job is gone
 * once it settles, however it ends.
 */
export function startJob(
  key: string,
  initial: JobProgress,
  work: (ctl: { signal: AbortSignal; report: (p: Partial<JobProgress>) => void; done: () => void }) => Promise<void>
): boolean {
  if (jobs.has(key)) return false;
  const job: Job = { key, startedAt: Date.now(), abort: new AbortController(), progress: { ...initial } };
  jobs.set(key, job);
  const report = (p: Partial<JobProgress>) => Object.assign(job.progress, p);
  // `done` lets work leave the registry before it returns, so its last
  // step can see whether any other run in its group is still going.
  const done = () => {
    if (jobs.get(key) === job) jobs.delete(key);
  };
  void work({ signal: job.abort.signal, report, done })
    .catch((err) => console.error(`[jobs] ${key} failed:`, err))
    .finally(() => {
      if (jobs.get(key) === job) jobs.delete(key);
    });
  return true;
}

/** Stops the run for `key` at once. False if none is going. */
export function stopJob(key: string): boolean {
  const job = jobs.get(key);
  if (!job) return false;
  job.abort.abort();
  return true;
}
