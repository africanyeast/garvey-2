import { query, type McpSdkServerConfigWithInstance, type Options, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { CallCancelled, type CallUsage } from "./client";
import type { PluginEffort, PluginModel } from "@/lib/plugins/types";

// The agent loop (ROADMAP.md; artifacts/RESEARCH_SPEC.md, Phase 2): the same
// Claude Agent SDK as `complete`, with tools and more than one turn. Like
// `complete`, it is isolated from this machine: no settings, no file or
// shell tools, no connectors, only the built-in tools named here and the
// caller's own in-process tool server.

/** Hard ceilings a run can't pass (decision 14). */
export interface AgentLimits {
  /** Model turns. */
  turns: number;
  /** The token budget the model is told about and paces itself to. */
  tokens: number;
  /** Dollars, as the SDK estimates them: the final stop. */
  usd: number;
}

/** One tool call, as it is made, for live progress and the run record. */
export interface AgentToolCall {
  /** The tool's own name (`WebSearch`, or a server tool's name without its
   * `mcp__<server>__` prefix). */
  name: string;
  input: Record<string, unknown>;
}

export interface AgentOptions {
  system: string;
  prompt: string;
  model: PluginModel;
  effort: PluginEffort;
  thinking: boolean;
  /** Built-in Claude Code tools the loop may use (e.g. `WebSearch`). */
  builtinTools: string[];
  /** The caller's own tools, as one in-process server. */
  server?: { name: string; config: McpSdkServerConfigWithInstance; tools: string[] };
  limits: AgentLimits;
  signal?: AbortSignal;
  onToolCall?: (call: AgentToolCall) => void;
  /** Running total of tokens, as each turn reports its usage. */
  onTokens?: (tokens: number) => void;
}

/** How a loop ended: on its own, or at one of its ceilings. */
export type AgentEnd = "done" | "max_turns" | "max_budget" | "error";

export interface AgentResult {
  end: AgentEnd;
  /** The loop's last words (empty if it ended at a ceiling). */
  text: string;
  turns: number;
  usage: CallUsage;
  error?: string;
}

const tokensOf = (u: { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }) =>
  (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);

/** Every token a usage counts. */
export const totalTokens = (u: Pick<CallUsage, "input" | "cacheWrite" | "cacheRead" | "output">) => u.input + u.cacheWrite + u.cacheRead + u.output;

/**
 * Runs the loop to its end and returns how it ended and what it cost. A
 * loop that hits a ceiling is not an error: it returns with `end` saying
 * which, so the caller can still use what the tools saved. Stopping it
 * through `signal` throws `CallCancelled`.
 */
export async function runAgent(o: AgentOptions): Promise<AgentResult> {
  if (o.signal?.aborted) throw new CallCancelled();
  const abortController = new AbortController();
  const stop = () => abortController.abort();
  o.signal?.addEventListener("abort", stop, { once: true });
  const started = performance.now();

  const serverTools = o.server ? o.server.tools.map((t) => `mcp__${o.server!.name}__${t}`) : [];
  const options: Options = {
    model: o.model,
    systemPrompt: o.system,
    tools: o.builtinTools,
    allowedTools: [...o.builtinTools, ...serverTools],
    // Anything not listed above is refused, never asked about.
    permissionMode: "dontAsk",
    maxTurns: o.limits.turns,
    maxBudgetUsd: o.limits.usd,
    taskBudget: { total: o.limits.tokens },
    effort: o.effort,
    thinking: o.thinking ? { type: "adaptive" } : { type: "disabled" },
    // As for `complete` (see client.ts): no CLAUDE.md, settings or the
    // account's connectors; only our own server.
    settingSources: [],
    strictMcpConfig: true,
    mcpServers: o.server ? { [o.server.name]: o.server.config } : {},
    persistSession: false,
    abortController,
  };

  // A message's usage is reported once per content block, under one id.
  const seen = new Map<string, number>();
  let result: Extract<SDKMessage, { type: "result" }> | null = null;
  try {
    for await (const message of query({ prompt: o.prompt, options })) {
      if (message.type === "assistant") {
        const m = message.message;
        if (m.usage) {
          seen.set(m.id, tokensOf(m.usage));
          o.onTokens?.([...seen.values()].reduce((a, b) => a + b, 0));
        }
        for (const block of m.content) {
          if (block.type !== "tool_use") continue;
          const prefix = o.server ? `mcp__${o.server.name}__` : "";
          const name = prefix && block.name.startsWith(prefix) ? block.name.slice(prefix.length) : block.name;
          o.onToolCall?.({ name, input: (block.input ?? {}) as Record<string, unknown> });
        }
      } else if (message.type === "result") {
        result = message;
      }
    }
  } catch (err) {
    if (o.signal?.aborted) throw new CallCancelled();
    throw err;
  } finally {
    o.signal?.removeEventListener("abort", stop);
  }
  if (o.signal?.aborted) throw new CallCancelled();
  if (!result) throw new Error("The agent loop ended without a result");

  // Every model call the query made (the loop and its web searches).
  const models = Object.values(result.modelUsage ?? {});
  const usage: CallUsage = models.length
    ? {
        input: models.reduce((a, m) => a + m.inputTokens, 0),
        cacheWrite: models.reduce((a, m) => a + m.cacheCreationInputTokens, 0),
        cacheRead: models.reduce((a, m) => a + m.cacheReadInputTokens, 0),
        output: models.reduce((a, m) => a + m.outputTokens, 0),
        usd: result.total_cost_usd,
        apiMs: result.duration_api_ms,
      }
    : {
        input: result.usage.input_tokens,
        cacheWrite: result.usage.cache_creation_input_tokens,
        cacheRead: result.usage.cache_read_input_tokens,
        output: result.usage.output_tokens,
        usd: result.total_cost_usd,
        apiMs: result.duration_api_ms,
      };
  console.log(
    `[ai/agent] ${o.model} ${result.subtype} in ${result.num_turns} turns, ${Math.round((performance.now() - started) / 1000)}s, ` +
      `$${usage.usd.toFixed(4)}, ${totalTokens(usage)} tokens`
  );
  const base = { turns: result.num_turns, usage };
  switch (result.subtype) {
    case "success":
      return { ...base, end: "done", text: result.result };
    case "error_max_turns":
      return { ...base, end: "max_turns", text: "" };
    case "error_max_budget_usd":
      return { ...base, end: "max_budget", text: "" };
    default:
      return { ...base, end: "error", text: "", error: result.errors?.join("; ") || result.stop_reason || "The agent loop failed" };
  }
}
