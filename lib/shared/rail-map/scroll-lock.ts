// One counted lock on the page's scroll, shared by the rail map's group
// panel and its modals (ui-jobs 965): each holder locks on mount and
// unlocks on unmount, and the body's overflow returns to what it was only
// when the last one lets go, whatever order they unmount in.

type Body = { style: { overflow: string } };

let held = 0;
let before = "";

/** Lock `body`'s scroll; returns the unlock, which runs once. */
export function railScrollLock(body: Body): () => void {
  if (held === 0) {
    before = body.style.overflow;
    body.style.overflow = "hidden";
  }
  held += 1;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    held -= 1;
    if (held === 0) body.style.overflow = before;
  };
}
