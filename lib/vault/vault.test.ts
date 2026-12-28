import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { StoreError } from "@/lib/store";

// lib/vault on an empty vault in a temp directory. The vault's location is
// read from the cwd when lib/vault/paths is first imported, so the modules
// are imported after changing into it.

let tmp: string;
let P: typeof import("./project");
let N: typeof import("./notes");
let C: typeof import("./comments");
let D: typeof import("./draft");
let V: typeof import("./variants");
let R: typeof import("./research");
let M: typeof import("./merge");
let VH: typeof import("./versions");
let F: typeof import("./folders");

beforeAll(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), "vault-test-"));
  const cwd = process.cwd();
  process.chdir(tmp);
  try {
    // bun runs every test file in one process: if anything imported
    // lib/vault before this file, the vault is already pinned to the
    // checkout's real vault/. Never run these writes against it.
    const { VAULT_DIR } = await import("./paths");
    if (!(await realpath(path.dirname(VAULT_DIR))).startsWith(await realpath(tmp))) {
      throw new Error(`lib/vault was already loaded for ${VAULT_DIR}; refusing to run vault tests against it`);
    }
    [P, N, C, D, V, R, M, VH, F] = await Promise.all([
      import("./project"),
      import("./notes"),
      import("./comments"),
      import("./draft"),
      import("./variants"),
      import("./research"),
      import("./merge"),
      import("./versions"),
      import("./folders"),
    ]);
  } finally {
    process.chdir(cwd);
  }
});
afterAll(async () => {
  await rm(tmp, { recursive: true, force: true });
});

const para = (text: string) => [{ type: "paragraph" as const, content: text }];
const draft = [
  { id: "s1", type: "section", content: [{ type: "text", text: "Opening" }], children: [] },
  { id: "b1", type: "paragraph", content: [{ type: "text", text: "First block text" }], children: [] },
];

describe("notes, comments and trash on links", () => {
  let a: Awaited<ReturnType<typeof P.createProject>>;
  let b: Awaited<ReturnType<typeof P.createProject>>;
  let noteId: string;

  test("set up two projects", async () => {
    a = await P.createProject({ title: "Alpha" });
    b = await P.createProject({ title: "Beta" });
    await D.saveDraft(a.slug, draft as never);
    expect((await P.listProjects()).map((p) => p.title).sort()).toEqual(["Alpha", "Beta"]);
  });

  test("a note's links are checked and relabelled", async () => {
    const note = await N.createNote({
      body: para("hello") as never,
      links: [
        { rel: "about", to: { id: a.id } },
        { rel: "filed-under", to: { id: a.id, block: "s1" }, label: "Opening", place: "section" },
        { rel: "about", to: { id: b.id }, label: "stale" },
        { rel: "about", to: { id: a.id, block: "b1" }, place: "block" },
      ],
    });
    noteId = note.id;
    expect(note.links).toEqual([
      { rel: "filed-under", to: { id: a.id, block: "s1" }, label: "Opening", place: "section" },
      { rel: "about", to: { id: b.id }, label: "Beta" },
      { rel: "about", to: { id: a.id, block: "b1" }, label: "First block text", place: "block" },
    ]);
    expect((await N.listNotes()).map((n) => n.id)).toEqual([noteId]);
  });

  test("bad links are refused", async () => {
    const two = [
      { rel: "filed-under", to: { id: a.id } },
      { rel: "filed-under", to: { id: b.id } },
    ];
    await expect(N.createNote({ body: para("x") as never, links: two })).rejects.toBeInstanceOf(StoreError);
    const missing = [{ rel: "filed-under", to: { id: "01M2M6B8E1K3K939PM8B4GREWF" } }];
    await expect(N.createNote({ body: para("x") as never, links: missing })).rejects.toBeInstanceOf(StoreError);
    await expect(N.createNote({ body: para("x") as never, links: [{ rel: "comment-on", to: { id: a.id } }] })).rejects.toBeInstanceOf(StoreError);
  });

  test("an inbox capture is a note with no filed-under", async () => {
    const capture = await N.createNote({ body: para("capture") as never });
    expect(capture.links).toEqual([]);
    const updated = await N.updateNote(capture.id, { links: [{ rel: "about", to: { id: b.id } }] });
    expect(updated?.links).toEqual([{ rel: "about", to: { id: b.id }, label: "Beta" }]);
  });

  test("pinning a note keeps its time, and unpinning drops the field", async () => {
    const n = await N.createNote({ body: para("pin me") as never });
    expect(n.pinned).toBe(false);
    const file = path.join(tmp, "vault", "things", `${n.id}.md`);
    const before = (await readFile(file, "utf8")).match(/updated_at: .*/)?.[0];
    const pinned = await N.updateNote(n.id, { pinned: true });
    expect(pinned?.pinned).toBe(true);
    const text = await readFile(file, "utf8");
    expect(text).toContain("pinned: true");
    expect(text.match(/updated_at: .*/)?.[0]).toBe(before);
    const unpinned = await N.updateNote(n.id, { pinned: false });
    expect(unpinned?.pinned).toBe(false);
    expect(await readFile(file, "utf8")).not.toContain("pinned");
  });

  test("comments go on a block in a project, nothing else", async () => {
    const onBlock = await C.createComment({ on: { id: a.id, block: "b1" }, text: "block comment" });
    expect(onBlock.links).toEqual([{ rel: "comment-on", to: { id: a.id, block: "b1" }, label: "First block text" }]);
    await expect(C.createComment({ on: { id: noteId }, text: "note comment" })).rejects.toBeInstanceOf(StoreError);
    await expect(C.createComment({ on: { id: a.id }, text: "whole project" })).rejects.toBeInstanceOf(StoreError);
    expect((await C.listComments()).length).toBe(1);
  });

  test("an alt version is alternate-of its block", async () => {
    const alt = await V.createVariant(a.slug, { block: "b1", content: para("alt")[0] as never, order: 0 });
    expect(alt.links).toEqual([{ rel: "alternate-of", to: { id: a.id, block: "b1" } }]);
  });

  test("a trashed note whose project is gone comes back as an inbox capture, tags kept", async () => {
    expect(await N.trashNote(noteId)).toBe(true);
    expect((await N.listTrashedNotes()).map((n) => n.id)).toEqual([noteId]);
    expect(await P.deleteProject(a.slug)).toBe(true);
    const restored = await N.restoreNote(noteId);
    expect(restored?.links).toEqual([
      { rel: "about", to: { id: a.id }, label: "Alpha" },
      { rel: "about", to: { id: a.id, block: "s1" }, label: "Opening", place: "section" },
      { rel: "about", to: { id: b.id }, label: "Beta" },
      { rel: "about", to: { id: a.id, block: "b1" }, label: "First block text", place: "block" },
    ]);
    expect(await N.listTrashedNotes()).toEqual([]);
  });

  test("a project is trashed and restored by id with its contents", async () => {
    const trashed = await P.listTrashedProjects();
    expect(trashed.map((t) => [t.id, t.title])).toEqual([[a.id, "Alpha"]]);
    // The block comment, the alt, and the comment on the note (filed under
    // the project when the project was trashed) all went with it.
    expect(await C.listComments()).toEqual([]);
    expect(await V.listVariants(a.slug)).toEqual([]);
    const back = await P.restoreProject(a.id);
    expect(back?.id).toBe(a.id);
    expect((await C.listComments()).map((c) => c.text).sort()).toEqual(["block comment", "note comment"]);
    expect((await V.listVariants(a.slug)).length).toBe(1);
  });

  test("a trashed note filed under a live project is restored into it", async () => {
    const note = await N.createNote({ body: para("filed") as never, links: [{ rel: "filed-under", to: { id: b.id } }] });
    await N.trashNote(note.id);
    const restored = await N.restoreNote(note.id);
    expect(restored?.links).toEqual([{ rel: "filed-under", to: { id: b.id }, label: "Beta" }]);
  });

  test("a duplicate copies only the text — no notes or comments", async () => {
    await N.createNote({ body: para("in alpha") as never, links: [{ rel: "filed-under", to: { id: a.id, block: "s1" } }] });
    const variantsBefore = (await V.listVariants(a.slug)).length;
    const copy = await P.duplicateProject(a.slug);
    expect(copy?.title).toBe("Alpha Copy");
    expect((await C.listComments()).some((c) => c.links[0].to.id === copy!.id)).toBe(false);
    const notes = await N.listNotes();
    expect(notes.some((n) => n.links[0]?.rel === "filed-under" && n.links[0].to.id === copy!.id)).toBe(false);
    expect((await V.listVariants(copy!.slug)).length).toBe(variantsBefore);
  });
});

describe("writings and their agents", () => {
  let r: Awaited<ReturnType<typeof P.createProject>>;

  test("a new writing has no agent and no candidates on disk", async () => {
    r = await P.createProject({});
    expect(r.agent).toBeUndefined();
    const raw = await readFile(path.join(tmp, "vault", "things", `${r.id}.md`), "utf8");
    expect(raw).toContain("kind: project");
    expect(raw).not.toContain("candidates");
    expect(raw).not.toMatch(/^(type|agent):/m);
  });

  test("an agent is set once picked, and a made-up one is none", async () => {
    r = (await P.updateProject(r.slug, { agent: "nonsense" as never }))!;
    expect(r.agent).toBeUndefined();
    r = (await P.updateProject(r.slug, { agent: "message" }))!;
    expect((await P.getProject(r.slug))?.agent).toBe("message");
    const raw = await readFile(path.join(tmp, "vault", "things", `${r.id}.md`), "utf8");
    expect(raw).toMatch(/^agent: message$/m);
  });

  test("setting it to none (null) clears it, and nothing else changes", async () => {
    let w = await P.createProject({ title: "Plain", brief: "keep me" });
    w = (await P.updateProject(w.slug, { agent: "email" }))!;
    w = (await P.updateProject(w.slug, { agent: null as never }))!;
    expect(w.agent).toBeUndefined();
    expect(w.brief).toBe("keep me");
    expect((await P.getProject(w.slug))?.agent).toBeUndefined();
    await P.deleteProject(w.slug);
  });

  test("a message's title follows its brief until the writer sets one", async () => {
    r = (await P.updateProject(r.slug, { brief: "@tola: are you free on the 12th for the panel?" }))!;
    expect(r.title).toBe("Reply to @tola");
    expect(r.slug).toBe("reply-to-tola");
    r = (await P.updateProject(r.slug, { brief: "Are you free on the 12th for the panel?" }))!;
    expect(r.title).toBe("Are you free on the 12th");
    r = (await P.updateProject(r.slug, { title: "Tola's panel" }))!;
    r = (await P.updateProject(r.slug, { brief: "Something else" }))!;
    expect(r.title).toBe("Tola's panel");
  });

  test("a brief keeps its files with their read text, and ignores anything that isn't one", async () => {
    const shot = { kind: "image" as const, label: "chat.png", url: "/api/uploads/x-chat.png", transcription: { blocks: [], updatedAt: "2026-10-28T00:00:00.000Z" } };
    r = (await P.updateProject(r.slug, { attachments: [shot] }))!;
    expect((await P.getProject(r.slug))?.attachments).toEqual([shot]);
    r = (await P.updateProject(r.slug, { attachments: [{ kind: "image", label: "x", url: "file:///etc/passwd" }] }))!;
    expect((await P.getProject(r.slug))?.attachments).toEqual([shot]);
    r = (await P.updateProject(r.slug, { attachments: [] }))!;
    const raw = await readFile(path.join(tmp, "vault", "things", `${r.id}.md`), "utf8");
    expect(raw).not.toContain("attachments");
  });

  test("a writing with no agent: its title never follows its brief", async () => {
    let d = await P.createProject({});
    d = (await P.updateProject(d.slug, { brief: "@sam: hi" }))!;
    expect(d.title).toBe("");
    await P.deleteProject(d.slug);
  });

  test("its draft takes block comments and versions", async () => {
    await D.saveDraft(r.slug, para("Thanks, but I can't make it.").map((b) => ({ ...b, id: "rb1" })) as never);
    const c = await C.createComment({ on: { id: r.id, block: "rb1" }, text: "too blunt?" });
    expect(c.links[0].to).toEqual({ id: r.id, block: "rb1" });
    await V.createVariant(r.slug, { block: "rb1", content: para("alt")[0] as never, order: 0 });
    expect((await V.listVariants(r.slug)).length).toBe(1);
  });

  test("it is trashed and restored with its comments, keeping its agent", async () => {
    await P.deleteProject(r.slug);
    expect(await P.getProject(r.slug)).toBeNull();
    expect((await C.listComments()).some((c) => c.text === "too blunt?")).toBe(false);
    const back = await P.restoreProject(r.id);
    expect(back?.agent).toBe("message");
    expect((await C.listComments()).some((c) => c.text === "too blunt?")).toBe(true);
    expect((await V.listVariants(back!.slug)).length).toBe(1);
  });
});

describe("merging notes (MERGE_SPEC.md)", () => {
  let proj: Awaited<ReturnType<typeof P.createProject>>;
  let a: string, b: string, c: string, merged: string;
  const att = { url: "/api/uploads/b.png", name: "b.png", type: "image/png", size: 1 };
  const image = { type: "image", props: { url: "/api/uploads/x.png" } };

  test("set up a document and three notes", async () => {
    proj = await P.createProject({ title: "Merge target" });
    await D.saveDraft(proj.slug, draft as never);
    a = (await N.createNote({ body: para("Subsidy hit renters first") as never, links: [{ rel: "filed-under", to: { id: proj.id } }] })).id;
    b = (
      await N.createNote({
        body: [...para("Renters felt it before anyone"), image] as never,
        links: [{ rel: "about", to: { id: proj.id, block: "s1" }, place: "section" }],
        attachments: [att as never],
      })
    ).id;
    c = (await N.createNote({ body: para("A closed one") as never })).id;
    await N.updateNote(c, { resolved: true, pinned: true });
  });

  test("refuses fewer than two live notes", async () => {
    await expect(M.mergeNotes({ notes: [a] })).rejects.toThrow(StoreError);
    await expect(M.mergeNotes({ notes: [a, a] })).rejects.toThrow(StoreError);
    await expect(M.mergeNotes({ notes: [a, "01ZZZZZZZZZZZZZZZZZZZZZZZZ"] })).rejects.toThrow(StoreError);
  });

  test("makes a new note, verbatim in the order picked, and trashes the rest", async () => {
    const res = await M.mergeNotes({ notes: [b, a, c] });
    merged = res.note.id;
    expect([a, b, c]).not.toContain(merged);
    expect(res.merged).toEqual([b, a, c]);
    expect(res.note.merged).toBe(true);
    expect(res.note.resolved).toBe(false);
    expect(res.note.pinned).toBe(true);
    expect(res.note.body).toEqual([...para("Renters felt it before anyone"), image, ...para("Subsidy hit renters first"), ...para("A closed one")] as never);
    expect(res.note.attachments?.map((x) => x.url)).toEqual([att.url]);
    // The first note has no filing; the next one's document files it, and
    // the first note's section tag, in that document, files it there.
    expect(res.note.links.some((l) => l.rel === "filed-under" && l.to.id === proj.id && l.to.block === "s1")).toBe(true);

    const live = (await N.listNotes()).map((n) => n.id);
    expect(live).toContain(merged);
    for (const id of [a, b, c]) expect(live).not.toContain(id);
    const trashed = await N.listTrashedNotes();
    for (const id of [a, b, c]) expect(trashed.find((t) => t.id === id)?.links).toContainEqual({ rel: "merged-into", to: { id: merged } });
  });

  test("unmerge brings every note back as it was and deletes the merged note", async () => {
    // One was already restored by hand from Trash.
    await N.restoreNote(a);
    const res = (await M.unmergeNote(merged))!;
    expect(new Set(res.restored.map((n) => n.id))).toEqual(new Set([a, b, c]));
    const byIdMap = new Map((await N.listNotes()).map((n) => [n.id, n]));
    expect(byIdMap.has(merged)).toBe(false);
    expect(byIdMap.get(b)!.body).toEqual([...para("Renters felt it before anyone"), image] as never);
    expect(byIdMap.get(b)!.attachments?.map((x) => x.url)).toEqual([att.url]);
    expect(byIdMap.get(c)!.resolved).toBe(true);
    for (const id of [a, b, c]) expect(byIdMap.get(id)!.links.some((l) => l.rel === "merged-into")).toBe(false);
    expect((await N.listTrashedNotes()).some((t) => t.id === merged)).toBe(false);
    expect(await M.unmergeNote(merged)).toBeNull();
    expect(await M.unmergeNote(a)).toBeNull();
  });
});

// Inline content as the editor stores it, which search reads.
const text = (t: string) => [{ type: "paragraph" as const, content: [{ type: "text", text: t, styles: {} }] }];

describe("research (RESEARCH_SPEC.md, Phase 1)", () => {
  let proj: Awaited<ReturnType<typeof P.createProject>>;
  let id: string;

  test("a research item is tagged like a note and listed apart from notes", async () => {
    proj = await P.createProject({ title: "Obidient essay" });
    await D.saveDraft(proj.slug, draft as never);
    const notesBefore = (await N.listNotes()).length;
    const r = await R.createResearch({
      brief: text("Peter Obi\nHis record as governor of Anambra.") as never,
      links: [
        { rel: "filed-under", to: { id: proj.id } },
        { rel: "about", to: { id: proj.id, block: "s1" }, place: "section" },
      ],
    });
    id = r.id;
    expect(r.kind).toBe("research");
    expect(r.status).toBe("idle");
    expect(r.brief).toEqual(text("Peter Obi\nHis record as governor of Anambra.") as never);
    expect(r.links[0]).toMatchObject({ rel: "filed-under", to: { id: proj.id }, label: "Obidient essay" });
    expect(r.links[1]).toMatchObject({ rel: "about", to: { id: proj.id, block: "s1" }, label: "Opening" });
    expect((await R.listResearch()).map((x) => x.id)).toContain(id);
    expect(await N.listNotes()).toHaveLength(notesBefore);
    // The same link checks as a note's.
    await expect(R.createResearch({ links: [{ rel: "comment-on", to: { id: proj.id } }] })).rejects.toThrow(StoreError);
  });

  test("the brief and the findings are edited apart; pinning isn't an edit", async () => {
    const r = (await R.updateResearch(id, { body: text("Findings by hand.") as never }))!;
    expect(r.body).toEqual(text("Findings by hand.") as never);
    expect(r.brief).toEqual(text("Peter Obi\nHis record as governor of Anambra.") as never);
    const raw = await readFile(path.join(tmp, "vault", "things", `${id}.md`), "utf-8");
    expect(raw).toContain("kind: research");
    expect(raw).toContain("status: idle");
    const pinned = (await R.updateResearch(id, { pinned: true }))!;
    expect(pinned.pinned).toBe(true);
    expect(await R.updateResearch("01J0000000000000000000000Z", { pinned: true })).toBeNull();
  });

  test("search finds it by its brief and its findings", async () => {
    const { searchVault } = await import("@/lib/search");
    const byBrief = (await searchVault("Anambra")).filter((x) => x.kind === "research");
    expect(byBrief).toHaveLength(1);
    expect(byBrief[0]).toMatchObject({ researchId: id, projectSlug: proj.slug, where: "research" });
    expect((await searchVault("by hand")).some((x) => x.researchId === id)).toBe(true);
  });

  test("trash and restore, on its own and with its project", async () => {
    expect(await R.trashResearch(id)).toBe(true);
    expect((await R.listResearch()).some((x) => x.id === id)).toBe(false);
    const trashed = (await N.listTrashedNotes()).find((x) => x.id === id)!;
    expect(trashed.kind).toBe("research");
    expect(trashed.body).toEqual(text("Peter Obi\nHis record as governor of Anambra.") as never);
    const back = (await N.restoreNote(id))!;
    expect("kind" in back && back.kind).toBe("research");

    // Filed under the project, it goes to the trash with it and comes back with it.
    await P.deleteProject(proj.slug);
    expect((await R.listResearch()).some((x) => x.id === id)).toBe(false);
    expect((await N.listTrashedNotes()).some((x) => x.id === id)).toBe(false);
    await P.restoreProject(proj.id);
    expect((await R.listResearch()).some((x) => x.id === id)).toBe(true);
  });
});

describe("research runs (RESEARCH_SPEC.md, Phase 2)", () => {
  test("sources are saved once per url; findings are saved with a cites link the client can't drop", async () => {
    const S = await import("./sources");
    const { vault } = await import("./store");
    const store = await vault();
    const proj = await P.createProject({ title: "Runs essay" });
    const r = await R.createResearch({ brief: text("Peter Obi") as never, links: [{ rel: "filed-under", to: { id: proj.id } }] });

    const page = { url: "https://www.example.com/obi/#top", title: "Obi", text: "Peter Obi was governor of Anambra State from 2006 to 2014." };
    const a = await S.saveSource(store, page);
    const b = await S.saveSource(store, { ...page, url: "https://www.example.com/obi" });
    expect(b.id).toBe(a.id);
    expect(a.site).toBe("example.com");
    expect((await S.findSourceByUrl(store, "https://www.example.com/obi#x"))?.id).toBe(a.id);
    const raw = await readFile(path.join(tmp, "vault", "things", `${a.id}.md`), "utf-8");
    expect(raw).toContain("kind: source");
    expect(raw).toContain("created_by: agent");

    expect(await R.addFinding(r.id, { claim: "Obi governed Anambra 2006–2014.", quote: "governor of Anambra State from 2006 to 2014", source: a.id })).toBe(1);
    expect(await R.addFinding(r.id, { claim: "Again", quote: "Peter Obi was governor", source: a.id })).toBe(2);
    let item = (await R.listResearch()).find((x) => x.id === r.id)!;
    expect(item.findings).toBe(2);
    expect(item.links.filter((l) => l.rel === "cites")).toEqual([{ rel: "cites", to: { id: a.id } }]);

    // The client sends links as it has them, cites included: kept, not refused.
    item = (await R.updateResearch(r.id, { links: item.links }))!;
    expect(item.links.filter((l) => l.rel === "cites")).toHaveLength(1);
    item = (await R.updateResearch(r.id, { links: item.links.filter((l) => l.rel !== "cites") }))!;
    expect(item.links.filter((l) => l.rel === "cites")).toHaveLength(1);
  });

  test("the first write-up is the body; a later one waits as a proposal", async () => {
    const r = await R.createResearch({ brief: text("Fuel subsidy") as never });
    expect(await R.saveWriteUp(r.id, text("First write-up") as never)).toBe("body");
    expect(await R.saveWriteUp(r.id, text("Second write-up") as never)).toBe("proposal");
    let item = (await R.listResearch()).find((x) => x.id === r.id)!;
    expect(item.body).toEqual(text("First write-up") as never);
    expect(item.proposal).toEqual(text("Second write-up") as never);
    item = (await R.settleProposal(r.id, true))!;
    expect(item.body).toEqual(text("Second write-up") as never);
    expect(item.proposal).toBeUndefined();
    await R.saveWriteUp(r.id, text("Third") as never);
    item = (await R.settleProposal(r.id, false))!;
    expect(item.body).toEqual(text("Second write-up") as never);
    expect(item.proposal).toBeUndefined();
  });

  test("run state; an item marked running with no run going reads as stopped", async () => {
    const r = await R.createResearch({ brief: text("x") as never });
    const run = { turns: 4, searches: 3, reads: 2, tokens: 12000, usd: 0.05 };
    let item = (await R.setRunState(r.id, { status: "failed", ranAt: "2026-11-05T10:00:00.000Z", run, error: "boom" }))!;
    expect(item).toMatchObject({ status: "failed", ranAt: "2026-11-05T10:00:00.000Z", run, error: "boom" });
    item = (await R.setRunState(r.id, { status: "running", error: null }))!;
    expect(item.status).toBe("stopped");
    expect(item.error).toBeUndefined();
  });
});

describe("version history", () => {
  test("starts from what was there, coalesces a stretch of writing, and restores without losing anything", async () => {
    const w = await P.createProject({ title: "Versioned" });
    // A blank draft has no history.
    expect(await VH.listVersions(w.id)).toEqual([]);
    await D.saveDraft(w.slug, para("one") as never);
    await D.saveDraft(w.slug, para("one two") as never);
    let list = await VH.listVersions(w.id);
    expect(list.length).toBe(1);
    expect((await VH.getVersion(w.id, list[0].id))?.blocks).toEqual(para("one two"));

    // A save past the window starts a new version; an unchanged save adds nothing.
    const later = new Date(Date.parse(list[0].started) + VH.VERSION_WINDOW_MS + 1000);
    await VH.recordVersion(w.id, para("one two three") as never, { now: later });
    await VH.recordVersion(w.id, para("one two three") as never, { now: later });
    list = await VH.listVersions(w.id);
    expect(list.map((v) => v.words)).toEqual([3, 2]);

    // Restoring the first: the draft is it again, and the version it
    // replaced is still in the list, sealed.
    const first = list[1].id;
    expect(await D.restoreVersion(w.slug, first)).toEqual(para("one two"));
    expect(await D.getDraft(w.slug)).toEqual(para("one two"));
    list = await VH.listVersions(w.id);
    expect(list.length).toBe(3);
    expect(list[0].origin).toBe("restored");
    expect(list[1].sealed).toBe(true);
    // The next edit goes into the restored version, not over the old one.
    await D.saveDraft(w.slug, para("one two again") as never);
    list = await VH.listVersions(w.id);
    expect(list.length).toBe(3);
    expect(list[1].words).toBe(3);
  });

  test("a draft written before history began is kept as the first version", async () => {
    const w = await P.createProject({ title: "Old" });
    const store = await (await import("./store")).vault();
    await store.update(w.id, (t) => ({ ...t, body: JSON.stringify(para("from before")) }), { touch: false });
    await D.saveDraft(w.slug, para("from now") as never);
    const list = await VH.listVersions(w.id);
    expect(list.map((v) => v.origin ?? "")).toEqual(["", "original"]);
  });
});

describe("sidebar projects (folders of writings)", () => {
  test("file writings in a project, reorder, rename, and delete it", async () => {
    const videos = await F.createFolder("Videos");
    const essays = await F.createFolder("");
    expect(essays.title).toBe("Untitled project");
    expect((await F.listFolders()).map((f) => f.id)).toEqual([essays.id, videos.id]);

    const one = await P.createProject({ title: "Script one", folder: videos.id });
    const two = await P.createProject({ title: "Script two" });
    expect(one.folder).toBe(videos.id);
    expect(two.folder).toBeUndefined();

    // A drag into the project: its whole list, with the folder.
    await P.reorderProjects([two.slug, one.slug], videos.id);
    const inVideos = (await P.listProjects()).filter((p) => p.folder === videos.id).map((p) => p.slug);
    expect(inVideos).toEqual([two.slug, one.slug]);

    // A plain reorder leaves filing alone; null takes it out.
    await P.reorderProjects([one.slug, two.slug]);
    expect((await P.getProject(one.slug))?.folder).toBe(videos.id);
    await P.reorderProjects([one.slug], null);
    expect((await P.getProject(one.slug))?.folder).toBeUndefined();

    // Editing a writing keeps its project.
    await P.updateProject(two.slug, { brief: "about the videos" });
    expect((await P.getProject(two.slug))?.folder).toBe(videos.id);

    await F.reorderFolders([videos.id]);
    expect((await F.listFolders()).map((f) => f.id)).toEqual([videos.id, essays.id]);
    expect((await F.renameFolder(essays.id, "  Essays "))?.title).toBe("Essays");

    expect(await F.deleteFolder(videos.id)).toBe(true);
    expect((await F.listFolders()).map((f) => f.id)).toEqual([essays.id]);
    expect((await P.getProject(two.slug))?.folder).toBeUndefined();
  });
});
