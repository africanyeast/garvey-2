import { describe, expect, test } from "bun:test";
import { notesToMarkdown } from "./exportNotes";

describe("notesToMarkdown", () => {
  test("writes each note with its date, tags, body and attachments", () => {
    const md = notesToMarkdown(
      [
        {
          time: "2026-11-17T09:05:00",
          tags: [{ text: "Garvey" }, { text: "Intro" }, { text: "Garvey" }],
          body: [
            { id: "a", type: "heading", props: { level: 2 }, content: "Idea" },
            { id: "b", type: "bulletListItem", content: "one", children: [{ id: "c", type: "bulletListItem", content: "nested" }] },
          ],
          attachments: [{ kind: "link", label: "example.com", url: "https://example.com" }],
        },
        { time: "2026-11-16T10:00:00", tags: [], resolved: true, body: [{ id: "d", type: "paragraph", content: "plain" }] },
      ] as never,
      { title: "Inbox notes", now: new Date("2026-11-18T12:00:00") }
    );
    expect(md).toContain("# Inbox notes\n\nExported 2026-11-18 12:00 · 2 notes");
    expect(md).toContain("## Note 1\n\nDate: 2026-11-17 09:05\nTags: Garvey, Intro\n\n## Idea\n\n- one\n  - nested");
    expect(md).toContain("- link: [example.com](https://example.com)");
    expect(md).toContain("## Note 2\n\nDate: 2026-11-16 10:00 (closed)\n\nplain");
    expect(md.split("## Note 2")[1]).not.toContain("Tags:");
  });
});
