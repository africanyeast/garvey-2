/**
 * Goes to one block of a BlockNote editor — scrolls it into view and
 * flashes it — wherever the editor is: the draft, the brief, a note. Used by
 * search, to land on the very place a result was found.
 *
 * The flash is an overlay on `document.body` that follows the block for its
 * short life, never a class or node inside the editor: ProseMirror owns that
 * subtree, and writing into it is what froze the browser before.
 */

const FLASH_MS = 1800;
const WAIT_MS = 3000;

/** Which block: by its id (a draft, whose ids are kept), or the first one
 * whose text contains `text` (a brief or note, matched as the search was). */
export type BlockMatch = { id: string } | { text: string };

const squash = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

function findTarget(scope: ParentNode, match: BlockMatch): HTMLElement | null {
  if ("id" in match) {
    const outer = scope.querySelector<HTMLElement>(`.bn-block-outer[data-id="${CSS.escape(match.id)}"]`);
    return outer?.querySelector<HTMLElement>(".bn-block-content") ?? outer;
  }
  const want = squash(match.text);
  if (!want) return null;
  for (const el of scope.querySelectorAll<HTMLElement>(".bn-block-content")) {
    if (squash(el.textContent ?? "").includes(want)) return el;
  }
  return null;
}

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === "auto" || overflowY === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/** Waits (up to a few seconds) for the editor and block to be on screen —
 * a page or panel may still be mounting — then scrolls to it and flashes
 * it. `scope` is asked again each frame, as the editor may not exist yet. */
export function flashBlock(scope: () => ParentNode | null, match: BlockMatch) {
  const until = performance.now() + WAIT_MS;
  const seek = () => {
    const root = scope();
    const target = root && findTarget(root, match);
    if (!target) {
      if (performance.now() < until) requestAnimationFrame(seek);
      return;
    }
    target.scrollIntoView({ block: "center", behavior: "smooth" });
    const scroller = scrollParent(target);

    const overlay = document.createElement("div");
    overlay.className = "search-flash";
    overlay.setAttribute("aria-hidden", "true");
    document.body.appendChild(overlay);
    const end = performance.now() + FLASH_MS;
    const follow = () => {
      if (performance.now() >= end || !target.isConnected) {
        overlay.remove();
        return;
      }
      const r = target.getBoundingClientRect();
      const top = r.top - 4;
      const bottom = r.bottom + 4;
      // Clipped to the scroller, so it never floats over a header.
      const clip = scroller?.getBoundingClientRect();
      const visTop = Math.max(top, clip?.top ?? -Infinity);
      const visBottom = Math.min(bottom, clip?.bottom ?? Infinity);
      Object.assign(overlay.style, {
        top: `${visTop}px`,
        left: `${r.left - 8}px`,
        width: `${r.width + 16}px`,
        height: `${Math.max(0, visBottom - visTop)}px`,
      });
      requestAnimationFrame(follow);
    };
    follow();
  };
  requestAnimationFrame(seek);
}
