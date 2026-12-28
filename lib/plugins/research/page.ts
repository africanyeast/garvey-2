import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

// Reading a web page on our own server (artifacts/RESEARCH_SPEC.md,
// decision 17): fetched and cleaned here, with no model tokens, then saved
// whole as a source. The agent is handed the cleaned text, in parts.

/** How much of a page one `read_source` call returns (~7–8k tokens). */
export const PART_CHARS = 30_000;
/** What is kept of a page at most, so one enormous page can't fill the vault. */
const MAX_TEXT = 400_000;
const MAX_BYTES = 5_000_000;
const TIMEOUT_MS = 20_000;

export interface Page {
  url: string;
  title: string;
  text: string;
}

export class PageError extends Error {}

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»", copy: "©", reg: "®", trade: "™",
  eacute: "é", egrave: "è", aacute: "á", agrave: "à", oacute: "ó", iacute: "í", uacute: "ú", ccedil: "ç", ntilde: "ñ",
  ouml: "ö", uuml: "ü", auml: "ä", middot: "·", bull: "•", deg: "°", euro: "€", pound: "£", shy: "",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

const DROP = ["script", "style", "noscript", "svg", "template", "iframe", "nav", "header", "footer", "aside", "form", "button", "select", "figure"];
const BLOCK = "p|div|section|article|main|li|h[1-6]|tr|blockquote|pre|table|ul|ol|dl|dd|dt|figcaption|hr";

/** The largest `<tag>…</tag>` in the html, by length, when there is one. */
function largest(html: string, tag: string): string | null {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "gi");
  let best: string | null = null;
  for (const m of html.matchAll(re)) if (!best || m[1].length > best.length) best = m[1];
  return best;
}

/** A page's readable text: the article (or main part) without menus,
 * scripts and other furniture, one paragraph per line group. */
export function htmlToText(html: string): { title: string; text: string } {
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']*)["']/i)?.[1];
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const title = decodeEntities((og || titleTag || "").replace(/\s+/g, " ").trim());

  let s = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<head\b[\s\S]*?<\/head>/i, "");
  for (const tag of DROP) s = s.replace(new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`, "gi"), " ");
  const body = largest(s, "article") ?? largest(s, "main") ?? s;
  // An article shorter than a paragraph is usually a teaser card; read the page.
  const root = body.replace(/<[^>]+>/g, "").trim().length > 500 ? body : s;

  const text = root
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(new RegExp(`</?(?:${BLOCK})\\b[^>]*>`, "gi"), "\n\n")
    .replace(/<\/t[dh]>/gi, " | ")
    .replace(/<[^>]+>/g, "");
  const lines = decodeEntities(text)
    .split("\n")
    .map((l) => l.replace(/[ \t ]+/g, " ").trim());
  const out: string[] = [];
  for (const l of lines) {
    if (l || (out.length && out[out.length - 1])) out.push(l);
  }
  return { title, text: out.join("\n").replace(/\n{3,}/g, "\n\n").trim() };
}

const PRIVATE_V4 = [/^10\./, /^127\./, /^0\./, /^169\.254\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];

function isPrivateAddress(addr: string): boolean {
  if (isIP(addr) === 4) return PRIVATE_V4.some((re) => re.test(addr));
  const a = addr.toLowerCase();
  return a === "::1" || a === "::" || a.startsWith("fc") || a.startsWith("fd") || a.startsWith("fe80") || a.startsWith("::ffff:127.") || a.startsWith("::ffff:10.") || a.startsWith("::ffff:192.168.");
}

/** Only public web pages: a page the agent found could otherwise point it
 * at this app's own server or the local network. */
async function checkPublic(url: URL): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new PageError("Only http and https pages can be read.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new PageError("That address is not a public web page.");
  }
  const addrs = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (!addrs.length) throw new PageError(`Couldn't find ${host}.`);
  if (addrs.some(isPrivateAddress)) throw new PageError("That address is not a public web page.");
}

/** Fetches a page and cleans it. Throws `PageError` with a reason the agent
 * can read (not found, not a web page, empty). */
export async function fetchPage(rawUrl: string, signal?: AbortSignal): Promise<Page> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new PageError("That isn't a url.");
  }
  await checkPublic(url);
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, {
      redirect: "follow",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: {
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
        accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5",
        "accept-language": "en",
      },
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new PageError(timeout.aborted ? "The page took too long to load." : "The page couldn't be loaded.");
  }
  // A redirect could land somewhere private; check where it ended up.
  if (res.url && res.url !== url.toString()) await checkPublic(new URL(res.url));
  if (!res.ok) throw new PageError(`The page answered ${res.status}.`);
  const type = res.headers.get("content-type") ?? "";
  const isHtml = /html|xml/i.test(type) || !type;
  if (!isHtml && !/text\/plain/i.test(type)) throw new PageError(`Not a web page (${type.split(";")[0]}); only HTML and plain text can be read.`);
  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) throw new PageError("The page is too large to read.");
  const raw = (await res.text()).slice(0, MAX_BYTES);
  const { title, text } = isHtml ? htmlToText(raw) : { title: "", text: raw.trim() };
  if (text.length < 200) throw new PageError("The page has almost no readable text (it may need JavaScript or a login).");
  return { url: res.url || url.toString(), title: title || url.hostname, text: text.slice(0, MAX_TEXT) };
}

/** Part `n` (from 1) of a page's text, cut at a paragraph where it can be. */
export function pagePart(text: string, n: number): { text: string; part: number; parts: number } {
  const starts = [0];
  while (starts[starts.length - 1] + PART_CHARS < text.length) {
    const from = starts[starts.length - 1];
    const cut = text.lastIndexOf("\n\n", from + PART_CHARS);
    starts.push(cut > from + PART_CHARS / 2 ? cut + 2 : from + PART_CHARS);
  }
  const parts = starts.length;
  const part = Math.min(Math.max(1, Math.floor(n) || 1), parts);
  return { text: text.slice(starts[part - 1], part < parts ? starts[part] : text.length), part, parts };
}

/** Text as quotes are compared: one kind of quote mark, dash and space,
 * case ignored. "Word for word" still, but not undone by a curly quote. */
export function normalizeForQuote(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[‘’‚‛′`]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐‑‒–—―−]/g, "-")
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Whether `quote` appears word for word in `text`. */
export function quoteIsIn(quote: string, text: string): boolean {
  const q = normalizeForQuote(quote).replace(/^["']|["']$/g, "").trim();
  return q.length >= 8 && normalizeForQuote(text).includes(q);
}
