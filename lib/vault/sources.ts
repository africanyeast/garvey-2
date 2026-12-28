import type { Store, Thing } from "@/lib/store";
import { vault } from "./store";

// Sources (artifacts/RESEARCH_SPEC.md, decisions 7 and 19): a web page a
// research run read, saved once per url and shared by every research item
// that cites it. The header holds where it came from; the body is the
// page's whole cleaned text, so a quote can always be checked against it.
// Made by the agent, never by the writer.

export interface Source {
  id: string;
  url: string;
  title: string;
  site: string;
  accessedAt: string;
  text: string;
}

export function toSource(t: Thing): Source {
  const h = t.header;
  return {
    id: h.id,
    url: (h.url as string) ?? "",
    title: (h.title as string) ?? "",
    site: (h.site as string) ?? "",
    accessedAt: (h.accessed_at as string) ?? h.created_at,
    text: t.body,
  };
}

/** A url as sources are matched by: no fragment, no trailing slash. */
export function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    const s = u.toString();
    return s.endsWith("/") && u.pathname !== "/" ? s.slice(0, -1) : s;
  } catch {
    return url.trim();
  }
}

/** The site a url is on, without "www.". */
export function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export async function findSourceByUrl(store: Store, url: string): Promise<Source | null> {
  const want = normalizeUrl(url);
  const t = (await store.list({ kind: "source" })).find((s) => normalizeUrl(s.header.url as string) === want);
  return t ? toSource(t) : null;
}

export async function saveSource(store: Store, page: { url: string; title: string; text: string }): Promise<Source> {
  const existing = await findSourceByUrl(store, page.url);
  if (existing) return existing;
  const t = await store.create({
    kind: "source",
    created_by: "agent",
    body: page.text,
    fields: { url: normalizeUrl(page.url), title: page.title, site: siteOf(page.url), accessed_at: new Date().toISOString() },
  });
  return toSource(t);
}

export async function getSource(id: string): Promise<Source | null> {
  const t = await (await vault()).get(id);
  return t && t.header.kind === "source" ? toSource(t) : null;
}
