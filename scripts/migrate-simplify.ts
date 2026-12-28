// Block versions are gone (2026-12-28): each alt version still live becomes
// a note filed under its writing and tagged to its block, dated as the
// version was; the version itself goes to Trash on disk, not deleted. A
// version that is empty, or says just what its block says, makes no note.
//
// Runs on `--vault <dir>` (default ./vault). Prints what it would do;
// `--write` does it. Back the vault up first. Safe to run twice.
//   bun scripts/migrate-simplify.ts [--vault <dir>] [--write]
import path from "node:path";
import { Store, alternateOf, blockText, deterministicUlid, findBlock, labelSnippet, parseBlocks, type Link } from "@/lib/store";
import { projectDisplayTitle } from "@/app/lib/writing-os/types";

const args = process.argv.slice(2);
const WRITE = args.includes("--write");
const at = args.indexOf("--vault");
const store = new Store(path.resolve(at >= 0 ? args[at + 1] : "vault"));

let notes = 0;
let skipped = 0;
for (const v of await store.list({ kind: "variant" })) {
  const target = alternateOf(v.header.links);
  const project = target && (await store.get(target.id));
  if (!target || !project || project.header.trashed_at !== null) {
    console.log(`left alone ${v.header.id}: no live writing`);
    continue;
  }
  const content = JSON.parse(v.body);
  const text = blockText(content).trim();
  const block = target.block ? findBlock(parseBlocks(project.body), target.block) : undefined;
  const current = block ? blockText(block).trim() : null;
  const title = projectDisplayTitle({ title: (project.header.title as string) ?? "", slug: project.header.slug as string });
  const makesNote = !!text && text !== current;
  console.log(`${makesNote ? "note" : "no note"} ${v.header.id} in “${title}”${block ? "" : " (block gone)"}: ${text.length} characters`);
  if (makesNote) notes++;
  else skipped++;
  if (!WRITE) continue;

  if (makesNote) {
    const id = deterministicUlid(Date.parse(v.header.created_at), `variant:${v.header.id}`);
    const links: Link[] = [{ rel: "filed-under", to: { id: project.header.id }, label: title }];
    if (block) links.push({ rel: "about", to: { id: project.header.id, block: target.block! }, label: labelSnippet(current ?? ""), place: "block" });
    if (!(await store.get(id))) {
      await store.create({
        id,
        kind: "note",
        body: JSON.stringify([content]),
        links,
        created_at: v.header.created_at,
        updated_at: v.header.updated_at,
        created_by: v.header.created_by,
        fields: { resolved: false },
      });
    }
  }
  await store.trash(v.header.id);
}
console.log(`\n${notes} note(s), ${skipped} with nothing to keep${WRITE ? ", written" : " (dry run; --write to apply)"}. ${store.problems.length} unreadable file(s).`);
