/**
 * Where a cited passage is in a source's text, as [start, end), or null.
 * Matched word for word but forgiving of what a quote check forgives too
 * (case, spacing, curly or straight quotes, dashes): the words in order,
 * anything that isn't a letter or digit between them.
 */
export function locatePassage(text: string, quote: string): [number, number] | null {
  const exact = text.indexOf(quote);
  if (quote && exact >= 0) return [exact, exact + quote.length];
  const words = quote.match(/[\p{L}\p{N}]+/gu);
  if (!words?.length) return null;
  const escaped = words.slice(0, 120).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const m = new RegExp(escaped.join("[^\\p{L}\\p{N}]+"), "iu").exec(text);
  return m ? [m.index, m.index + m[0].length] : null;
}
