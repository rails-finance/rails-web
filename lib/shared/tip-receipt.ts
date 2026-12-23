// A receipt opened from a figure in a tip's bubble (the first view's tip
// figures). The receipt draws outside the tip (prov-inspector.tsx portals it
// to the body), so a press or focus in it would read as "elsewhere" and close
// the tip, taking the receipt's anchor with it. While an interactive tip's
// bubble holds the pinned receipt's anchor, the receipt and a modal opened
// from it count as the tip's. Every other tip behaves as before.
// Tested by scripts/test/tip-receipt.test.mjs.

/** The receipt's popover or sheet, and a modal opened from it (the class ladder). */
export const RECEIPT_CHROME_SELECTOR = '[data-prov-chrome], [aria-modal="true"]';

interface Contains {
  contains(node: Node | null): boolean;
}
interface Closest {
  closest(selector: string): unknown;
}

/** Whether an interactive tip's bubble holds the pinned receipt's anchor. */
export function tipHoldsReceipt({
  interactive,
  bubble,
  anchor,
}: {
  interactive: boolean;
  bubble: Contains | null;
  anchor: Node | null;
}): boolean {
  return interactive && bubble != null && anchor != null && bubble.contains(anchor);
}

/** Whether a press or a move of focus to `target` keeps the tip open: it lands
 *  in the receipt the tip holds. `null` (focus leaving for no element, as a
 *  press on the receipt's text gives) counts as the receipt's while one is
 *  held; a press elsewhere has already closed it by then. */
export function staysWithReceipt(held: boolean, target: Closest | null): boolean {
  if (!held) return false;
  if (target == null || typeof target.closest !== "function") return true;
  return target.closest(RECEIPT_CHROME_SELECTOR) != null;
}
