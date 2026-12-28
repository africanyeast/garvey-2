import { readFileSync } from "node:fs";
import path from "node:path";
import { CallCancelled, complete, type CallUsage } from "@/lib/ai/client";
import { runAgent, totalTokens, type AgentResult } from "@/lib/ai/agent";
import { filedUnder } from "@/lib/store";
import { recordRun } from "@/lib/context/runs";
import { getOSConfig } from "@/lib/vault/config";
import { vault } from "@/lib/vault/store";
import { parseBody } from "@/lib/vault/blocks";
import { getSource } from "@/lib/vault/sources";
import { randomUUID } from "node:crypto";
import { addFollowup, endFollowup, findingsOf, followupsOf, liveResearch, saveInsertions, saveSuggestions, saveWriteUp, setRunState, updateResearch } from "@/lib/vault/research";
import { documentPlainText } from "@/app/lib/writing-os/blockText";
import type { ResearchFinding, ResearchProgress, ResearchRunStats } from "@/app/lib/writing-os/types";
import { gatePlugin } from "../gate";
import { isRunning, jobsIn, startJob, stopJob } from "../jobs";
import { effectiveSettings } from "../settings";
import type { Plugin } from "../types";
import { manifest } from "./manifest";
import { researchServer, SERVER_NAME, TOOL_NAMES } from "./tools";
import { findingsText, writeUpToBlocks, type CitedFinding } from "./writeup";
import { insertWriteUp, outline } from "./place";
import { parseLoopReply } from "./leads";

// Running a research item (artifacts/RESEARCH_SPEC.md, Phase 2): the brief
// goes to the agent loop, in the background, with web search and our two
// tools; each finding is saved as it is recorded; then a separate one-shot
// call writes the findings up from what was recorded. The whole run is one
// record in the plugin's history, with its turns, searches, reads and cost.

const RULES_PATH = path.join(process.cwd(), "lib/plugins/research/rules.md");
const WRITEUP_PATH = path.join(process.cwd(), "lib/plugins/research/writeup.md");
const PLACE_PATH = path.join(process.cwd(), "lib/plugins/research/place.md");

const titleOf = (brief: string) => (brief.split("\n").find((l) => l.trim()) ?? "").trim().slice(0, 100) || "Untitled research";

const addUsage = (a: CallUsage, b: CallUsage): CallUsage => ({
  input: a.input + b.input,
  cacheWrite: a.cacheWrite + b.cacheWrite,
  cacheRead: a.cacheRead + b.cacheRead,
  output: a.output + b.output,
  usd: a.usd + b.usd,
  apiMs: a.apiMs + b.apiMs,
});

/** The findings with where each is from, for the write-up and the chips.
 * A finding whose source is gone is left out. */
async function citeFindings(findings: ResearchFinding[]): Promise<CitedFinding[]> {
  const sources = new Map<string, Awaited<ReturnType<typeof getSource>>>();
  const out: CitedFinding[] = [];
  for (const f of findings) {
    if (!sources.has(f.source)) sources.set(f.source, await getSource(f.source));
    const s = sources.get(f.source);
    if (s) out.push({ ...f, title: s.title, site: s.site, url: s.url });
  }
  return out;
}

/** What the loop is told it already has, when a run continues an earlier
 * one (decision 10). A follow-up is told the same, so it only looks for
 * what's new. */
function continuing(findings: CitedFinding[], followup?: string): string {
  if (!findings.length) return "";
  const list = findings.map((f) => `- ${f.claim} (${f.site})`).join("\n");
  return followup
    ? `\n\nThese findings are already recorded and saved. Don't record them again, and don't search for what they already answer:\n${list}`
    : `\n\nAn earlier run already recorded these findings. They are saved; don't record them again. Build on them, and look into what they leave out:\n${list}`;
}

/** The brief with the follow-ups asked since, as every later run reads it. */
function briefWithFollowups(brief: string, followups: { ask: string }[]): string {
  if (!followups.length) return brief;
  return `${brief}\n\nFollow-ups asked since:\n${followups.map((f) => `- ${f.ask}`).join("\n")}`;
}

/** What the progress line says for a tool call. */
function activityOf(name: string, input: Record<string, unknown>): string | null {
  if (name === "WebSearch" && typeof input.query === "string") return `Searching: ${input.query}`;
  if (name === "read_source" && typeof input.url === "string") {
    try {
      return `Reading: ${new URL(input.url).hostname.replace(/^www\./, "")}`;
    } catch {
      return "Reading a page";
    }
  }
  if (name === "record_finding") return "Recording a finding";
  return null;
}

/** Follow-ups one item may have going at once (decision 14). */
export const MAX_FOLLOWUPS = 3;

/** A follow-up's job key: under its item's, so `jobsIn(id)` finds it. */
const followupKey = (id: string, followup: string) => `${id}:${followup}`;

// One step at a time per item, for what must see the others' results:
// placing a follow-up's write-up into the findings (so each places against
// the findings with the others' additions in), and settling the item's
// state as a run ends (so the last to end knows it is the last).
const g = globalThis as { __researchLocks?: Map<string, Promise<unknown>> };
const locks = (g.__researchLocks ??= new Map());
function oneAtATime<T>(id: string, step: () => Promise<T>): Promise<T> {
  const prev = locks.get(id) ?? Promise.resolve();
  const next = prev.then(step, step);
  const tail = next.catch(() => {});
  locks.set(id, tail);
  void tail.then(() => {
    if (locks.get(id) === tail) locks.delete(id);
  });
  return next;
}

const END_NOTE: Record<AgentResult["end"], string> = {
  done: "",
  max_turns: "The search stopped at its turn limit before it finished.",
  max_budget: "The search stopped at its spending limit before it finished.",
  error: "The search ended early with an error.",
};

/**
 * Starts a run of research item `id` in the background. With `followup`
 * (Phase 3), it looks into just that question, the brief as background,
 * and inserts what it finds into the findings where it fits, marked for
 * Keep / Undo. Follow-ups run side by side, up to `MAX_FOLLOWUPS` at once,
 * each with its own progress, Stop and marks; a run of the whole brief runs
 * alone (decision 14). Refuses past those, on an empty brief, or if the
 * plugin may not run here.
 */
export async function startResearchRun(
  id: string,
  followup?: string,
  /** The suggestion this follow-up explores; it's removed from the list. */
  suggestion?: string
): Promise<{ ok: true; followup?: { id: string; ask: string; at: string } } | { ok: false; error: string; status?: number }> {
  const store = await vault();
  const item = await liveResearch(store, id);
  if (!item) return { ok: false, error: "not found", status: 404 };
  const going = jobsIn(id);
  if (isRunning(id)) return { ok: false, error: "This research is already running.", status: 409 };
  if (!followup && going.length) return { ok: false, error: "Wait for the follow-ups to finish, or stop them, then run the brief again.", status: 409 };
  if (followup && going.length >= MAX_FOLLOWUPS) {
    return { ok: false, error: `${MAX_FOLLOWUPS} follow-ups are already running. Wait for one to finish.`, status: 409 };
  }
  const brief = documentPlainText(typeof item.header.brief === "string" ? parseBody(item.header.brief) : []).trim();
  if (!brief) return { ok: false, error: "Write a brief first: what to look into.", status: 400 };
  const config = await getOSConfig();
  const refused = await gatePlugin(researchPlugin, config, filedUnder(item.header.links)?.to.id);
  if (refused) return { ok: false, error: refused, status: 403 };
  const settings = effectiveSettings(manifest, config);
  const limits = manifest.limits!;
  const earlier = findingsOf(item).length;
  const ask = followup?.replace(/\s+/g, " ").trim().slice(0, 1000) || undefined;
  const fid = ask ? randomUUID().slice(0, 8) : undefined;
  const at = new Date().toISOString();
  // Every run reads the follow-ups asked before it; a follow-up's own
  // question is its task, not part of the background.
  const asked = briefWithFollowups(brief, followupsOf(item));
  // A run of the whole brief settles every follow-up's marks as kept.
  if (ask && fid) await addFollowup(id, { id: fid, ask, at }, suggestion);
  else await updateResearch(id, { inserted: null });

  const key = fid ? followupKey(id, fid) : id;
  const initial = fid ? { activity: "Planning", findings: 0, tokens: 0, followup: ask } : { activity: "Planning", findings: earlier, tokens: 0 };
  const started = startJob(key, initial, async ({ signal, report, done }) => {
    const t0 = performance.now();
    if (!fid) await setRunState(id, { status: "running", error: null });
    let lastTokens = 0;
    const searches: string[] = [];
    const reads: string[] = [];
    let usage: CallUsage | undefined;
    let loop: AgentResult | undefined;
    let wroteTo: "body" | "proposal" | "inserted" | null = null;
    let error: string | undefined;
    let status: "done" | "stopped" | "failed" = "done";
    let findingsAfter = earlier;

    try {
      const already = await citeFindings(findingsOf(item));
      const system = `${readFileSync(RULES_PATH, "utf-8").trim()}\n\n<brief>\n${asked}\n</brief>${ask ? `\n\n<follow-up>\n${ask}\n</follow-up>` : ""}`;
      const server = researchServer(
        id,
        signal,
        {
          onRead: (s) => reads.includes(s.url) || reads.push(s.url),
          onFinding: (n) => report({ findings: fid ? n : earlier + n }),
        },
        fid
      );
      loop = await runAgent({
        system,
        prompt: ask
          ? `Research only the follow-up question: ${ask}\n\nThe brief is background. Don't research the rest of it again; size the run to this one question.${continuing(already, ask)}`
          : `Research the brief.${continuing(already)}`,
        ...settings,
        builtinTools: manifest.tools ?? [],
        server: { name: SERVER_NAME, config: server, tools: TOOL_NAMES },
        limits,
        signal,
        onToolCall: ({ name, input }) => {
          if (name === "WebSearch" && typeof input.query === "string") searches.push(input.query);
          const activity = activityOf(name, input);
          if (activity) report({ activity });
        },
        onTokens: (tokens) => {
          lastTokens = tokens;
          report({ tokens });
        },
      });
      usage = loop.usage;
      if (loop.end === "error") error = loop.error;

      const fresh = await liveResearch(store, id);
      const findings = fresh ? await citeFindings(findingsOf(fresh)) : [];
      findingsAfter = findings.length;
      // The closing reply: what it couldn't source, and the threads it
      // suggests exploring further (decision 23).
      const closing = parseLoopReply(loop.text);
      const gapsOf = (l: AgentResult) => [END_NOTE[l.end], closing.missing].filter(Boolean).join(" ");
      if (fresh && closing.leads.length) await saveSuggestions(id, closing.leads, ask ? "add" : "replace");
      else if (fresh && !ask && loop.end === "done") await saveSuggestions(id, [], "replace");
      if (!fresh) {
        status = "failed";
        error = "The research item was deleted during the run.";
      } else if (ask && fid) {
        // Only what this run recorded goes in; the rest is already there,
        // or is another follow-up's to place.
        const added = await citeFindings(findingsOf(fresh).filter((f) => f.run === fid));
        if (!added.length) {
          status = "failed";
          error ??= "The follow-up found nothing it could quote from a source.";
        } else {
          report({ activity: "Waiting to add to the findings", tokens: totalTokens(usage) });
          const gaps = gapsOf(loop);
          const l = loop;
          await oneAtATime(id, async () => {
          report({ activity: "Adding to the findings" });
          // Read now, so another follow-up's additions are in the outline.
          const current = await liveResearch(store, id);
          const sent = outline(parseBody(current?.body ?? fresh.body));
          let placeUsage: CallUsage | undefined;
          const reply = await complete({
            system: readFileSync(PLACE_PATH, "utf-8").trim(),
            prompt: [
              `<brief>\n${asked}\n</brief>`,
              `<follow-up>\n${ask}\n</follow-up>`,
              `<current-findings>\n${sent.text || "(empty)"}\n</current-findings>`,
              `<new-findings>\n${findingsText(added)}\n</new-findings>`,
              gaps ? `What the search couldn't get to: ${gaps}` : "",
            ],
            ...settings,
            signal,
            onUsage: (u) => (placeUsage = u),
          });
          if (placeUsage) usage = usage ? addUsage(usage, placeUsage) : placeUsage;
          const count = await saveInsertions(id, { id: fid, ask }, (body) => {
            // Placed against the findings as they are now. Should they have
            // changed since the outline was sent, a ref may point elsewhere,
            // so everything goes at the end instead.
            const now = outline(body);
            return insertWriteUp(body, now.text === sent.text ? now.refs : new Map(), reply, added);
          });
          if (count) wroteTo = "inserted";
          else {
            status = "failed";
            error = "The follow-up's write-up came back empty.";
          }
          if (l.end === "error") status = "failed";
          });
        }
      } else if (!findings.length) {
        status = "failed";
        error ??= "The run found nothing it could quote from a source.";
      } else {
        report({ activity: "Writing up", tokens: totalTokens(usage) });
        const gaps = gapsOf(loop);
        let writeUsage: CallUsage | undefined;
        const markdown = await complete({
          system: readFileSync(WRITEUP_PATH, "utf-8").trim(),
          prompt: [`<brief>\n${brief}\n</brief>`, `<findings>\n${findingsText(findings)}\n</findings>`, gaps ? `What the search couldn't get to: ${gaps}` : ""],
          ...settings,
          signal,
          onUsage: (u) => (writeUsage = u),
        });
        if (writeUsage) usage = addUsage(usage, writeUsage);
        wroteTo = await saveWriteUp(id, writeUpToBlocks(markdown, findings));
        if (loop.end === "error") status = "failed";
      }
    } catch (err) {
      if (err instanceof CallCancelled || signal.aborted) status = "stopped";
      else {
        status = "failed";
        error = err instanceof Error ? err.message : "The run failed";
      }
      const now = await store.get(id);
      if (now) findingsAfter = findingsOf(now).length;
    }

    const runRecord = await recordRun({
      plugin: manifest.id,
      ok: status === "done",
      title: ask ? `${titleOf(brief)} · follow-up` : titleOf(brief),
      ...(error ? { error } : status === "stopped" ? { error: "Stopped" } : {}),
      ms: { resolve: 0, run: Math.round(performance.now() - t0), ...(usage ? { api: usage.apiMs } : {}) },
      ...(usage ? { usage: { input: usage.input, cacheWrite: usage.cacheWrite, cacheRead: usage.cacheRead, output: usage.output, usd: usage.usd } } : {}),
      model: settings.model,
      input: { research: id, brief, ...(ask ? { followup: ask } : {}) },
      output: {
        end: status === "stopped" ? "stopped" : (loop?.end ?? "error"),
        turns: loop?.turns ?? 0,
        searches,
        reads,
        findings: { before: earlier, after: findingsAfter },
        ...(wroteTo ? { wroteTo } : {}),
        ...(loop?.text ? { gaps: loop.text } : {}),
      },
      context: null,
      ...(status === "stopped" ? { outcome: { status: "cancelled" as const, at: new Date().toISOString() } } : {}),
    });
    const run: ResearchRunStats = {
      runId: runRecord.id,
      turns: loop?.turns ?? 0,
      searches: searches.length,
      reads: reads.length,
      tokens: usage ? totalTokens(usage) : lastTokens,
      usd: usage?.usd ?? 0,
    };
    const ranAt = new Date().toISOString();
    if (!fid) {
      await setRunState(id, { status, ranAt, run, error: error ?? null });
      return;
    }
    // In turn, so of follow-ups ending together exactly one sees itself last.
    await oneAtATime(id, async () => {
      const last = jobsIn(id).every((j) => j.key === key);
      await endFollowup(id, fid, {
        ...(status !== "done" ? { outcome: status, error: error ?? (status === "stopped" ? "Stopped" : undefined) } : {}),
        run,
        ranAt,
        last,
      });
      done();
    });
  });
  if (!started) return { ok: false, error: "This research is already running.", status: 409 };
  return fid && ask ? { ok: true, followup: { id: fid, ask, at } } : { ok: true };
}

/** Stops a run at once (decision 14): one follow-up, by its id, or with
 * none given, whatever is going on the item. What it recorded is kept. */
export function stopResearchRun(id: string, followup?: string): boolean {
  if (followup) return stopJob(followupKey(id, followup));
  return jobsIn(id).map((j) => stopJob(j.key)).some(Boolean);
}

/** The runs going on an item, oldest first, for the live lines: a run of
 * the whole brief, or its side-by-side follow-ups. Empty if none is going. */
export function researchProgress(id: string): ResearchProgress[] {
  return jobsIn(id).map(({ key, progress }) => ({
    status: "running" as const,
    ...progress,
    ...(key !== id ? { key: key.slice(id.length + 1) } : {}),
  }));
}

export const researchPlugin: Plugin<unknown, unknown> = {
  manifest,
  // A run goes on in the background (startResearchRun), not through the
  // harness's request-and-answer call.
  run: async () => ({ ok: false, error: "Research runs from a research item: open it and press Run." }),
};
