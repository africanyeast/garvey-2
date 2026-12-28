// Merge (artifacts/MERGE_SPEC.md, decision 6): clears Organise's leftovers
// and converts earlier merges to the new shape.
//
// - A note other notes were merged into (it has `premerge`) becomes a
//   merged note: its own text from before the merge is saved as a note in
//   Trash, and `merged_from` lists that note and the notes merged into it,
//   so Unmerge brings them all back. `premerge` goes.
// - A note merged away (closed, `merged-into`) goes to Trash, open, keeping
//   its `merged-into` link.
// - Every note loses `original`, `organised_at` and `derived-from` links.
// - `organise` leaves .os/config.yaml's plugins.
//
// Runs on `--vault <dir>` (default ./vault; its .os is the sibling). Prints
// what it would do; `--write` does it. Run scripts/backup-vault.sh first,
// and stop the server (the store caches files).
//   bun scripts/migrate-merge.ts [--vault <dir>] [--write]
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { Store, deterministicUlid, type Link, type Thing } from "@/lib/store";

const args = process.argv.slice(2);
const WRITE = args.includes("--write");
const opt = (name: string) => (args.indexOf(name) >= 0 ? args[args.indexOf(name) + 1] : undefined);
const VAULT = path.resolve(opt("--vault") ?? "vault");
const CONFIG = path.join(path.dirname(VAULT), ".os", "config.yaml");

interface Premerge {
  body: string;
  links: Link[];
  attachments?: unknown[];
}

const store = new Store(VAULT);
const notes = await store.list({ kind: "note", trashed: "any" });
const snippet = (t: Thing | string) => (typeof t === "string" ? t : t.body).replace(/\s+/g, " ").slice(0, 70);
let changes = 0;
const say = (s: string) => {
  changes++;
  console.log(s);
};

// 1. Merged notes.
const kept = notes.filter((n) => n.header.premerge && typeof n.header.premerge === "object");
for (const k of kept) {
  const before = k.header.premerge as Premerge;
  const sources = notes
    .filter((n) => n.header.links.some((l) => l.rel === "merged-into" && l.to.id === k.header.id))
    .map((n) => n.header.id)
    .sort();
  const preId = deterministicUlid(Date.parse(k.header.created_at), `premerge:${k.header.id}`);
  say(`merged ${k.header.id}: its text before → ${preId} (Trash); merged_from [${[preId, ...sources].join(", ")}]`);
  say(`    before: ${snippet(before.body)}`);
  if (!WRITE) continue;
  if (!(await store.get(preId))) {
    await store.create({
      id: preId,
      kind: "note",
      body: before.body,
      links: [...before.links.filter((l) => l.rel === "filed-under" || l.rel === "about"), { rel: "merged-into", to: { id: k.header.id } }],
      created_at: k.header.created_at,
      updated_at: k.header.created_at,
      fields: { resolved: false, ...(before.attachments?.length ? { attachments: before.attachments } : {}) },
    });
    await store.trash(preId);
  }
  await store.update(k.header.id, (x) => {
    x.header.merged_from = [preId, ...sources];
    delete x.header.premerge;
    return x;
  }, { touch: false });
}

// 2. Notes merged away.
for (const n of notes) {
  const into = n.header.links.find((l) => l.rel === "merged-into");
  if (!into) continue;
  const trash = n.header.trashed_at === null;
  say(`merged away ${n.header.id} → ${into.to.id}: ${trash ? "to Trash, " : ""}open · ${snippet(n)}`);
  if (!WRITE) continue;
  await store.update(n.header.id, (x) => {
    x.header.resolved = false;
    return x;
  }, { touch: false });
  if (trash) await store.trash(n.header.id);
}

// 3. Organise's fields.
for (const n of notes) {
  const fields = ["original", "organised_at"].filter((f) => f in n.header);
  const derived = n.header.links.some((l) => l.rel === "derived-from");
  if (!fields.length && !derived) continue;
  say(`clear ${n.header.id}: ${[...fields, ...(derived ? ["derived-from"] : [])].join(", ")}`);
  if (!WRITE) continue;
  await store.update(n.header.id, (x) => {
    for (const f of fields) delete x.header[f];
    x.header.links = x.header.links.filter((l) => l.rel !== "derived-from");
    return x;
  }, { touch: false });
}

// 4. The plugin list.
const config = YAML.parse(await readFile(CONFIG, "utf-8")) as { plugins?: string[] };
if (config.plugins?.includes("organise")) {
  say(`config: drop organise from plugins`);
  if (WRITE) {
    const raw = await readFile(CONFIG, "utf-8");
    await writeFile(CONFIG, raw.replace(/^  - organise\n/m, ""), "utf-8");
  }
}

console.log(`\n${changes} change(s)${WRITE ? " written" : " (dry run; --write to apply)"}. ${store.problems.length} unreadable file(s).`);
