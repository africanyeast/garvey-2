import type { PluginManifest } from "../types";

export const manifest: PluginManifest = {
  id: "research",
  name: "Research",
  description:
    "Runs a research item's brief: searches the web, reads the pages worth citing, records each finding with the passage it comes from, then writes the findings up with a source on every claim.",
  data: [
    { what: "Findings", where: "on the research item, saved as each is recorded, so a stopped run keeps them" },
    { what: "Sources", where: "one per page read, with the page's text, shared by every research item that cites it" },
    { what: "A later run's write-up", where: "beside the findings, until you accept or discard it" },
  ],
  trigger: "command",
  kind: "agentic",
  // It is given the brief as its input; it declares no context of its own.
  // It writes the item's findings (`write:notes`) and uses the web.
  permissions: ["read:notes", "write:notes", "use:web"],
  tools: ["WebSearch"],
  // RESEARCH_SPEC.md, "Token efficiency": Sonnet at medium effort for the
  // loop and the write-up; nothing on Opus.
  model: "claude-sonnet-5",
  effort: "medium",
  thinking: false,
  // Proposed in the spec, to be tuned from the plugin's history.
  limits: { turns: 30, tokens: 200_000, usd: 3 },
};
