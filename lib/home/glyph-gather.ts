// The hero glyph's gather and the work that waits for it (ui-jobs 1034). The
// live sample's composition is a heavy client mount; run during the gather it
// takes the main thread the strokes' transforms run on, and the glide stutters.
// So the sample mounts once the gather has ended. Module state: it lasts one
// page load, and a soft navigation back to home finds it already settled.

let settled = false;
const waiting = new Set<() => void>();

/** The gather has ended, or will not play (reduced motion, a soft navigation). */
export function markGlyphSettled(): void {
  if (settled) return;
  settled = true;
  for (const run of waiting) run();
  waiting.clear();
}

/** Runs `run` once the gather has ended: at once if it already has. Returns
 *  the unsubscribe. */
export function onGlyphSettled(run: () => void): () => void {
  if (settled) {
    run();
    return () => {};
  }
  waiting.add(run);
  return () => waiting.delete(run);
}

/** Whether this page load has already played the gather. */
export function glyphHasSettled(): boolean {
  return settled;
}
