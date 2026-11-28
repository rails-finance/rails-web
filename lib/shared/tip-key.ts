// What Enter or Space does on a RevealTip (ui-jobs 877). On a link or a button
// inside an interactive bubble (the holder label's "Open the vault page",
// LinkedValue's tooltip link) the key is the control's: it opens the link
// natively and goes no further, so neither the tip around it nor a card header
// around the tip takes it. On the focusable wrapper it toggles the tip.
// Tested by scripts/test/tip-key.test.mjs.

/** The controls a bubble may hold, as RevealTip's click handler reads them. */
export const BUBBLE_CONTROL_SELECTOR = "a[href],button";

interface KeyTarget {
  closest(selector: string): unknown;
}
interface Bubble {
  contains(node: Node | null): boolean;
}

/** "control": leave the key to the control in the bubble and stop it there.
 *  "toggle": open or close the tip. null: not the tip's key. */
export function tipKeyAction({
  key,
  focusable,
  interactive,
  target,
  bubble,
}: {
  key: string;
  focusable: boolean;
  interactive: boolean;
  target: KeyTarget | null;
  bubble: Bubble | null;
}): "control" | "toggle" | null {
  if (key !== "Enter" && key !== " ") return null;
  if (interactive && bubble && target) {
    const control = target.closest(BUBBLE_CONTROL_SELECTOR);
    if (control != null && bubble.contains(control as Node)) return "control";
  }
  return focusable ? "toggle" : null;
}
