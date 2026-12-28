import { describe, expect, test } from "bun:test";
import { htmlToText, pagePart, PART_CHARS, quoteIsIn } from "./page";
import { writeUpToBlocks, type CitedFinding } from "./writeup";
import { insertWriteUp, outline, parsePlacement } from "./place";
import { locatePassage } from "@/app/lib/writing-os/passage";
import { MAX_SUGGESTIONS, mergeSuggestions, parseLoopReply } from "./leads";

describe("reading a page", () => {
  test("keeps the article's text, drops scripts, menus and furniture", () => {
    const para = "Peter Obi served two terms as governor of Anambra State. ".repeat(12);
    const html = `<html><head><title>Ignored</title><meta property="og:title" content="Obi&#8217;s record"></head>
      <body><nav><a>Home</a><a>Politics</a></nav><script>var x = 1;</script>
      <article><h1>Obi’s record</h1><p>${para}</p><ul><li>First &amp; second</li><li>Third</li></ul></article>
      <footer>Copyright</footer></body></html>`;
    const { title, text } = htmlToText(html);
    expect(title).toBe("Obi’s record");
    expect(text).toContain("Peter Obi served two terms");
    expect(text).toContain("- First & second");
    expect(text).not.toContain("var x");
    expect(text).not.toContain("Politics");
    expect(text).not.toContain("Copyright");
  });

  test("long pages come in parts that cover the whole text", () => {
    const text = Array.from({ length: 400 }, (_, i) => `Paragraph ${i} `.repeat(20)).join("\n\n");
    const first = pagePart(text, 1);
    expect(first.parts).toBeGreaterThan(1);
    expect(first.text.length).toBeLessThanOrEqual(PART_CHARS);
    let joined = "";
    for (let n = 1; n <= first.parts; n++) joined += pagePart(text, n).text;
    expect(joined).toBe(text);
    expect(pagePart(text, 999).part).toBe(first.parts);
    expect(pagePart("short", 1)).toEqual({ text: "short", part: 1, parts: 1 });
  });

  test("a quote must be word for word, forgiving only case, spacing, quote marks and dashes", () => {
    const page = "He said: “The subsidy is gone” — on 29 May 2023,\n  at his inauguration.";
    expect(quoteIsIn('"the subsidy is gone" - on 29 May 2023, at his inauguration', page)).toBe(true);
    expect(quoteIsIn("The subsidy has gone", page)).toBe(false);
    expect(quoteIsIn("gone", page)).toBe(false); // too short to mean anything
  });
});

const finding = (n: number, source = `S${n}`): CitedFinding => ({
  claim: `Claim ${n}`,
  quote: `Quote ${n}`,
  source,
  title: `Title ${source}`,
  site: `site${source}.com`,
  url: `https://site${source}.com/a`,
});

describe("the write-up as blocks", () => {
  const findings = [finding(1), finding(2), finding(3, "S1")];

  test("citations become chips after the claim; unknown numbers are dropped", () => {
    const blocks = writeUpToBlocks("Obi won in **Lagos** [F1][F2]. Nothing here [F9].", findings) as unknown as Array<{ type: string; content: Array<Record<string, unknown>> }>;
    const content = blocks[0].content;
    // The space before a chip goes: it sits right after the word it cites.
    expect(content.map((c) => c.type)).toEqual(["text", "text", "source", "source", "text"]);
    expect(content[0]).toEqual({ type: "text", text: "Obi won in ", styles: {} });
    expect(content[1]).toEqual({ type: "text", text: "Lagos", styles: { bold: true } });
    expect(content[2]).toEqual({ type: "source", props: { source: "S1", quote: "Quote 1", site: "siteS1.com" } });
    expect(content[4]).toEqual({ type: "text", text: ". Nothing here.", styles: {} });
  });

  test("headings, nested bullets and numbered lists; sources listed once each at the bottom", () => {
    const md = "## Record\n- Governor [F1]\n  - Two terms [F3]\n- Party [F2, F3]\n\n1. First [F2]";
    const blocks = writeUpToBlocks(md, findings) as unknown as Array<{ type: string; props?: { level?: number }; children?: unknown[]; content: Array<Record<string, unknown>> }>;
    expect(blocks.map((b) => b.type)).toEqual(["heading", "bulletListItem", "bulletListItem", "numberedListItem", "heading", "bulletListItem", "bulletListItem"]);
    expect(blocks[0].props?.level).toBe(2);
    expect(blocks[1].children).toHaveLength(1);
    expect(blocks[2].content.filter((c) => c.type === "source")).toHaveLength(2);
    expect(blocks[4].content[0]).toMatchObject({ text: "Sources" });
    expect(blocks[5].content[0]).toMatchObject({ type: "link", href: "https://siteS1.com/a" });
    expect(blocks[6].content[0]).toMatchObject({ type: "link", href: "https://siteS2.com/a" });
  });
});

describe("finding a passage in its source", () => {
  test("exactly, or word for word across marks and spacing", () => {
    const text = "Intro.\n\nHe said: “The subsidy is gone”, on 29 May 2023.";
    const start = text.indexOf("The subsidy");
    expect(locatePassage(text, "The subsidy is gone")).toEqual([start, start + 19]);
    const at = locatePassage(text, '"the subsidy is gone", on 29 May')!;
    expect(text.slice(at[0], at[1])).toBe("The subsidy is gone”, on 29 May");
    expect(locatePassage(text, "not there at all")).toBeNull();
  });
});

describe("a follow-up's write-up, put into the findings", () => {
  const f = (n: number, url = `https://site${n}.com/a`): CitedFinding => ({
    claim: `Claim ${n}`,
    quote: `Passage ${n}`,
    source: `src${n}`,
    title: `Page ${n}`,
    site: `site${n}.com`,
    url,
  });
  const p = (text: string, type = "paragraph", extra: Record<string, unknown> = {}) => ({ id: `id-${text}`, type, content: [{ type: "text", text, styles: {} }], ...extra });
  const body = () =>
    [
      p("Results", "heading", { props: { level: 2 } }),
      p("Obi won Lagos.", "bulletListItem"),
      p("Turnout was low.", "bulletListItem"),
      p("Sources", "heading", { props: { level: 3 } }),
      { id: "src-1", type: "bulletListItem", content: [{ type: "link", href: "https://site1.com/a", content: [] }] },
    ] as never[];
  const text = (b: { content?: unknown }) => JSON.stringify(b.content ?? "");

  test("the outline gives each block a ref and leaves out the sources", () => {
    const { text: o, refs } = outline(body());
    expect(o).toBe("b1 [heading h2] Results\nb2 [bullet] Obi won Lagos.\nb3 [bullet] Turnout was low.");
    expect(refs.size).toBe(3);
  });

  test("inserts after the block it names, only adds, and lists new sources", () => {
    const b = body();
    const { refs } = outline(b);
    const kept = JSON.stringify([b[0], b[1], b[2]]);
    const reply = "@after b2\n- Tinubu won Rivers [F2].\n\n@after end\n| State | Obi |\n|---|---|\n| Lagos | 582,454 [F1] |";
    const { body: out, inserted } = insertWriteUp(b, refs, reply, [f(1), f(2)]);
    const types = out.map((x: { type?: string }) => x.type);
    expect(types).toEqual(["heading", "bulletListItem", "bulletListItem", "bulletListItem", "table", "heading", "bulletListItem", "bulletListItem"]);
    expect(text(out[2])).toContain("Tinubu won Rivers");
    expect(text(out[2])).toContain('"source":"src2"');
    // What was there is untouched.
    expect(JSON.stringify([out[0], out[1], out[3]])).toBe(kept);
    // Site 1 was already listed; site 2 is added under Sources.
    expect(text(out[7])).toContain("https://site2.com/a");
    // The table, the new bullet and the new source are what's marked.
    expect(inserted).toHaveLength(3);
    expect(inserted).toContain((out[2] as { id: string }).id);
  });

  test("a ref it wasn't given, or none at all, goes at the end above the sources", () => {
    const b = body();
    const { refs } = outline(b);
    const { body: out } = insertWriteUp(b, refs, "Votes were disputed [F1].", [f(1)]);
    expect(text(out[3])).toContain("Votes were disputed");
    expect((out[4] as { type: string }).type).toBe("heading");
    expect(parsePlacement("@after b99\nX")).toEqual([{ after: "b99", markdown: "X" }]);
  });
});

describe("the loop's closing reply", () => {
  test("splits what's missing from the leads", () => {
    const r = parseLoopReply(
      "Missing: turnout by state for 2019.\nExplore further:\n- How did Obi's Anambra record shape his 2023 base? | one source only\n- **What is the Obidient movement's funding?**\n\n- What did INEC's IReV failures change? | sources disagree"
    );
    expect(r.missing).toBe("turnout by state for 2019.");
    expect(r.leads).toEqual([
      { ask: "How did Obi's Anambra record shape his 2023 base?", why: "one source only" },
      { ask: "What is the Obidient movement's funding?" },
      { ask: "What did INEC's IReV failures change?", why: "sources disagree" },
    ]);
  });

  test("reads 'nothing' as nothing missing, and a free reply as all missing", () => {
    expect(parseLoopReply("Missing: nothing\nExplore further:").missing).toBe("");
    expect(parseLoopReply("Nothing missing.")).toEqual({ missing: "", leads: [] });
    expect(parseLoopReply("Couldn't find 2019 figures.")).toEqual({ missing: "Couldn't find 2019 figures.", leads: [] });
  });

  test("merges leads without repeats or questions already asked, capped", () => {
    const kept = [{ id: "a", ask: "Who funds it?" }];
    const merged = mergeSuggestions(kept, [{ ask: "who funds it" }, { ask: "Asked before?" }, { ask: "New one" }], ["asked before"]);
    expect(merged.map((s) => s.ask)).toEqual(["Who funds it?", "New one"]);
    const many = mergeSuggestions([], Array.from({ length: 10 }, (_, i) => ({ ask: `Q${i}` })));
    expect(many).toHaveLength(MAX_SUGGESTIONS);
  });
});
