import { describe, expect, test } from "bun:test";
import { documentToMarkdown } from "./exportDocument";

const P = "proj-1";

describe("documentToMarkdown", () => {
  const md = documentToMarkdown(
    {
      id: P,
      title: "On Garvey",
      subtitle: "A short essay",
      agentLabel: "Email",
      brief: "For editors. Argue that Garvey matters.",
      attachments: [{ kind: "link", label: "example.com", url: "https://example.com" }],
      document: [
        { id: "intro", type: "paragraph", content: "Before any section." },
        {
          id: "s1",
          type: "section",
          content: "Opening",
          children: [
            { id: "b1", type: "paragraph", content: "The first claim is that Garvey built the largest mass movement of his time." },
            { id: "b2", type: "heading", props: { level: 2 }, content: "A sub-point" },
          ],
        },
        { id: "s2", type: "section", content: "Close", children: [] },
      ],
      notes: [
        { time: "2026-11-10T09:00:00", tags: [{ text: "Opening" }], body: [{ id: "n1", type: "paragraph", content: "Section note" }], links: [{ rel: "filed-under", to: { id: P, block: "s1" }, place: "section" }] },
        {
          time: "2026-11-11T09:00:00",
          tags: [],
          body: [{ id: "n2", type: "paragraph", content: "Block note" }],
          links: [
            { rel: "filed-under", to: { id: P } },
            { rel: "about", to: { id: P, block: "s2" }, place: "section" },
            { rel: "about", to: { id: P, block: "b1" }, place: "block" },
          ],
        },
        { time: "2026-11-12T09:00:00", tags: [], body: [{ id: "n3", type: "paragraph", content: "General note" }], links: [{ rel: "filed-under", to: { id: P } }] },
        { time: "2026-11-13T09:00:00", tags: [], resolved: true, body: [{ id: "n4", type: "paragraph", content: "Closed note" }], links: [{ rel: "filed-under", to: { id: P } }] },
      ],
      comments: {
        b1: [
          { text: "Source?", time: "2026-11-14T09:00:00", resolved: false },
          { text: "Done one", time: "2026-11-14T10:00:00", resolved: true },
        ],
      },
    } as never,
    { now: new Date("2026-11-19T14:02:00") }
  );

  test("header, brief and draft", () => {
    expect(md).toContain("# On Garvey\n\nA short essay\n\nExported 2026-11-19 14:02 · Set as: Email · 2 sections · 3 blocks · 3 notes · 1 comment");
    expect(md).toContain("## Brief\n\nFor editors. Argue that Garvey matters.\n\nAttachments:\n\n- link: [example.com](https://example.com)");
    expect(md).toContain("## Draft\n\nBefore any section.\n\n### Opening\n\nThe first claim is that Garvey built the largest mass movement of his time.\n\n#### A sub-point\n\n### Close");
  });

  test("notes and comments sit under the place they're about, in document order", () => {
    const onDraft = md.split("## Notes on the draft")[1].split("## General notes")[0];
    const section = onDraft.indexOf('### On section "Opening"');
    const block = onDraft.indexOf('### On block "The first claim is that Garvey built the largest mass movem…" (in section "Opening")');
    expect(section).toBeGreaterThan(-1);
    expect(block).toBeGreaterThan(section);
    expect(onDraft).toContain("#### Note 1\n\nDate: 2026-11-10 09:00\nTags: Opening\n\nSection note");
    expect(onDraft).toContain('#### Note 2\n\nDate: 2026-11-11 09:00\nAlso about: section "Close"\n\nBlock note');
    expect(onDraft).toContain("#### Comment\n\nDate: 2026-11-14 09:00\n\nSource?");
  });

  test("general notes last; closed notes and comments left out", () => {
    expect(md.split("## General notes")[1]).toContain("### Note 3\n\nDate: 2026-11-12 09:00\n\nGeneral note");
    expect(md).not.toContain("Closed note");
    expect(md).not.toContain("Done one");
  });
});
