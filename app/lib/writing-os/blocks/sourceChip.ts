import { createInlineContentSpec } from "@blocknote/core";

/**
 * A citation in a research item's findings (artifacts/RESEARCH_SPEC.md,
 * decision 8): a small chip with the source's site, carrying the passage it
 * cites. It holds the source's id, not its text; clicking it opens the
 * source with the passage shown (the research item's view listens for the
 * click, by `data-source-chip`). An atom: no text of its own, so search,
 * plain text and word counts read past it.
 */
export const createSourceChipSpec = () =>
  createInlineContentSpec(
    {
      type: "source" as const,
      propSchema: {
        source: { default: "" },
        quote: { default: "" },
        site: { default: "" },
      },
      content: "none" as const,
    },
    {
      render(inline) {
        const chip = document.createElement("span");
        chip.className = "wos-source-chip";
        chip.dataset.sourceChip = inline.props.source;
        chip.dataset.quote = inline.props.quote;
        chip.contentEditable = "false";
        chip.title = inline.props.quote ? `“${inline.props.quote}”` : "Source";
        chip.textContent = inline.props.site || "source";
        return { dom: chip };
      },
      toExternalHTML(inline) {
        const dom = document.createElement("sup");
        dom.textContent = `[${inline.props.site || "source"}]`;
        return { dom };
      },
    }
  );
