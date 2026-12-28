import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { VAULT_DIR, VERSION_PATH, THINGS_DIR } from "./paths";

let bootstrapped = false;

/**
 * Ensures the on-disk vault layout exists before any read/write.
 * Idempotent and cheap once `bootstrapped` is set, so every API route can
 * call this unconditionally instead of assuming setup happened.
 *
 * A vault with content but no VERSION file is a v1 vault (one folder per
 * project). This code must never write into one — that would scatter
 * `things/` into the old tree — so it refuses until it has been migrated
 * (artifacts/V2_SPEC.md, Phase 3).
 */
export async function ensureVault() {
  if (bootstrapped) return;

  await mkdir(VAULT_DIR, { recursive: true });
  if (existsSync(VERSION_PATH)) {
    const version = (await readFile(VERSION_PATH, "utf-8")).trim();
    if (version !== "2") throw new Error(`${VAULT_DIR} is vault version ${version}; this code reads version 2`);
  } else {
    const entries = (await readdir(VAULT_DIR)).filter((n) => !n.startsWith("."));
    if (entries.length > 0) {
      throw new Error(
        `${VAULT_DIR} is a v1 vault (no VERSION file). Migrate it first: scripts/migrate-vault.ts, in git history at commit 3b73a35 (artifacts/V2_SPEC.md, Phase 3).`
      );
    }
    await writeFile(VERSION_PATH, "2\n", "utf-8");
  }
  await mkdir(THINGS_DIR, { recursive: true });

  bootstrapped = true;
}
