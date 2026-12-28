import { describe, expect, test } from "bun:test";
import { isRunning, jobsIn, startJob, stopJob } from "./jobs";

const idle = { activity: "Planning", findings: 0, tokens: 0 };

describe("jobs: a research item's side-by-side follow-ups", () => {
  test("follow-ups group under their item, apart from the item's own run and other items", async () => {
    const release: (() => void)[] = [];
    const hold = () => new Promise<void>((r) => release.push(r));
    expect(startJob("r1:a", idle, hold)).toBe(true);
    expect(startJob("r1:b", idle, hold)).toBe(true);
    expect(startJob("r10", idle, hold)).toBe(true);
    // The same key twice is still refused.
    expect(startJob("r1:a", idle, hold)).toBe(false);
    expect(jobsIn("r1").map((j) => j.key)).toEqual(["r1:a", "r1:b"]);
    // A follow-up isn't the item's own run.
    expect(isRunning("r1")).toBe(false);
    release.forEach((r) => r());
    await new Promise((r) => setTimeout(r, 0));
    expect(jobsIn("r1")).toEqual([]);
    expect(jobsIn("r10")).toEqual([]);
  });

  test("done() leaves the registry before the work returns; Stop aborts one alone", async () => {
    let seen: string[] = [];
    let aborted = false;
    let release!: () => void;
    startJob("r2:b", idle, ({ signal }) => {
      signal.addEventListener("abort", () => (aborted = true));
      return new Promise<void>((r) => (release = r));
    });
    startJob("r2:a", idle, async ({ done }) => {
      done();
      seen = jobsIn("r2").map((j) => j.key);
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual(["r2:b"]);
    expect(stopJob("r2:b")).toBe(true);
    expect(aborted).toBe(true);
    release();
  });
});
