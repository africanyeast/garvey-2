/** Client-side counterpart to `lib/vault/time.ts`'s `formatRelative` — same
 * "2 min ago" / "Today, 10:24 AM" formatting, kept separate so client
 * components don't reach into the server-only `lib/vault` tree. */
export function formatRelativeClient(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.round(diffMs / 60000);

  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin} min ago`;

  const isToday = date.toDateString() === new Date().toDateString();
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (isToday) return `Today, ${time}`;

  const isYesterday = date.toDateString() === new Date(Date.now() - 86400000).toDateString();
  if (isYesterday) return `Yesterday, ${time}`;

  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + `, ${time}`;
}

const DAY = 86400000;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** A day, for a list: "22 Dec", with the year once it isn't this one. */
export function formatDay(at: number, now = Date.now()): string {
  const d = new Date(at);
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
  const year = d.getFullYear() === new Date(now).getFullYear() ? "" : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${month}${year}`;
}

/** When something was last edited, for a list: "2 min ago", "3 hours ago",
 * "Yesterday", then the day. */
export function formatEdited(at: number, now = Date.now()): string {
  const min = Math.round((now - at) / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const today = midnight(new Date(now));
  if (at >= today) {
    const hours = Math.round(min / 60);
    return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  }
  // Half a day back from midnight is always yesterday, whatever the clocks did.
  if (at >= midnight(new Date(today - DAY / 2))) return "Yesterday";
  return formatDay(at, now);
}
