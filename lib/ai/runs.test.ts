import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { recordRun } from "./runs";

let tmp: string;
beforeAll(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), "runs-test-"));
  process.env.WRITING_OS_RUNS_DIR = path.join(tmp, "runs");
});
afterAll(async () => {
  delete process.env.WRITING_OS_RUNS_DIR;
  await rm(tmp, { recursive: true, force: true });
});

test("each call is one line, with its cost and how it ended", async () => {
  const usage = { input: 40, cacheWrite: 0, cacheRead: 2300, output: 18, usd: 0.0012, apiMs: 900 };
  const id = await recordRun({ feature: "synonyms", ok: true, title: "Alternatives for “glad”", model: "m", ms: 1200.4, usage });
  await recordRun({ feature: "ocr", ok: false, error: "Cancelled", model: "m", ms: 10 });
  const files = await readdir(path.join(tmp, "runs"));
  expect(files).toHaveLength(1);
  const lines = (await readFile(path.join(tmp, "runs", files[0]), "utf-8")).trim().split("\n").map((l) => JSON.parse(l));
  expect(lines[0]).toMatchObject({ k: "r", id, p: "synonyms", ms: [0, 1200, null, 900], u: [40, 0, 2300, 18, 0.0012] });
  expect(lines[1]).toMatchObject({ p: "ocr", ok: 0, e: "Cancelled" });
});
