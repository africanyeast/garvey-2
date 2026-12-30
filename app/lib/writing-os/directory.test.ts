import { describe, expect, test } from "bun:test";
import { ulid } from "ulid";
import { directoryRows, folderCrumbs, recentRows, type Sort } from "./directory";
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
    expect(titles(null, "edited")).toEqual(["Empty", "Book", "b", "lost", "A"]);
    expect(titles(null, "title")).toEqual(["Book", "Empty", "A", "b", "lost"]);
  });
  test("a folder counts everything inside it and takes its latest edit", () => {
    const row = directoryRows(all, folders, null, "title")[0];
    expect(row).toMatchObject({ kind: "folder", count: 1, edited: Date.parse(day(12)) });
    expect(titles(book.id, "edited")).toEqual(["part one"]);
    expect(titles(part.id, "edited")).toEqual(["deep"]);
  });
  test("breadcrumbs, outermost first", () => {
    expect(folderCrumbs(folders, part.id).map((c) => c.label)).toEqual(["Book", "part one"]);
    expect(folderCrumbs(folders, "gone")).toEqual([]);
  });
  test("recent is by last edit, wherever it's filed", () => {
    expect(recentRows(all, 2).map((p) => p.title)).toEqual(["deep", "b"]);
  });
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
