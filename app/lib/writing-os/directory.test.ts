import { describe, expect, test } from "bun:test";
import { ulid } from "ulid";
import { directoryRows, folderCrumbs, recentWritings, type Sort } from "./directory";
import { documentEnding } from "./blockText";
import { formatDay, formatEdited } from "./time";
import type { Folder, Project } from "./types";

const day = (d: number) => new Date(2026, 11, d, 12).toISOString();
const writing = (title: string, created: number, edited: number, folder?: string) =>
  ({ id: title, slug: title, title, createdAt: day(created), updatedAt: day(edited), folder }) as Project;
const book: Folder = { id: ulid(Date.parse(day(1))), title: "Book" };
const part: Folder = { id: ulid(Date.parse(day(2))), title: "part one", parent: book.id };
const empty: Folder = { id: ulid(Date.parse(day(20))), title: "Empty" };
const folders = [empty, part, book];
const all = [writing("b", 3, 9), writing("A", 4, 5), writing("deep", 5, 12, part.id), writing("lost", 6, 6, "gone")];
const titles = (at: string | null, sort: Sort) => directoryRows(all, folders, at, sort).map((r) => r.title);

describe("the home page's directory", () => {
  test("folders and loose writings share one list, folders first", () => {
    expect(titles(null, { key: "edited", reversed: false })).toEqual(["Empty", "Book", "b", "lost", "A"]);
    expect(titles(null, { key: "title", reversed: false })).toEqual(["Book", "Empty", "A", "b", "lost"]);
    expect(titles(null, { key: "added", reversed: true })).toEqual(["Book", "Empty", "b", "A", "lost"]);
  });
  test("a folder counts everything inside it and takes its latest edit", () => {
    const row = directoryRows(all, folders, null, { key: "title", reversed: false })[0];
    expect(row).toMatchObject({ kind: "folder", count: 1, edited: Date.parse(day(12)) });
    expect(titles(book.id, { key: "edited", reversed: false })).toEqual(["part one"]);
    expect(titles(part.id, { key: "edited", reversed: false })).toEqual(["deep"]);
  });
  test("breadcrumbs, outermost first", () => {
    expect(folderCrumbs(folders, part.id).map((c) => c.label)).toEqual(["Book", "part one"]);
    expect(folderCrumbs(folders, "gone")).toEqual([]);
  });
  test("recent is by last edit, wherever it's filed", () => {
    expect(recentWritings(all, 2).map((p) => p.title)).toEqual(["deep", "b"]);
  });
});

test("an ending is the last lines, cut from the front", () => {
  const p = (content: string) => ({ type: "paragraph" as const, content });
  expect(documentEnding([p("One."), p(""), p("Two.")])).toBe("One.\nTwo.");
  expect(documentEnding([p("")])).toBe("");
  const long = documentEnding([p("start " + "word ".repeat(100) + "end")], 30);
  expect(long.startsWith("…word")).toBe(true);
  expect(long.endsWith("word end")).toBe(true);
});

test("when it was edited", () => {
  const now = new Date(2026, 11, 28, 9).getTime();
  const at = (...a: [number, number, number, number, number?]) => new Date(...a).getTime();
  expect(formatEdited(now - 5000, now)).toBe("Just now");
  expect(formatEdited(at(2026, 11, 28, 8, 20), now)).toBe("40 min ago");
  expect(formatEdited(at(2026, 11, 28, 6), now)).toBe("3 hours ago");
  expect(formatEdited(at(2026, 11, 27, 1), now)).toBe("Yesterday");
  expect(formatEdited(at(2026, 11, 26, 23), now)).toBe("26 Dec");
  expect(formatDay(at(2025, 0, 3, 9), now)).toBe("3 Jan 2025");
});
