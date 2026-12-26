// What a finger's drag over the full-screen event says
// (components/shared/event-view.tsx). Distances in px, times in ms.

/** A drag this long has a direction. */
const SLOP_PX = 8;
/** A drag this quick, in px a millisecond, is a flick, which needs less way. */
const FLICK = 0.5;
const FLICK_PX = 32;
const CLOSE_PX = 110;

/** Sideways only where the drag is clearly so: scrolling comes first. */
export function swipeAxis(dx: number, dy: number): "x" | "y" | null {
  const [x, y] = [Math.abs(dx), Math.abs(dy)];
  if (Math.max(x, y) < SLOP_PX) return null;
  return x > y * 1.4 ? "x" : "y";
}

export const swipeCloses = (dy: number, ms: number): boolean => dy >= CLOSE_PX || (dy >= FLICK_PX && dy / ms >= FLICK);

/** Left goes to the next event (1), right to the one before (-1); 0 springs
 *  back. */
export function swipeSteps(dx: number, ms: number, width: number): -1 | 0 | 1 {
  const far = Math.abs(dx);
  if (far < width * 0.25 && !(far >= FLICK_PX && far / ms >= FLICK)) return 0;
  return dx < 0 ? 1 : -1;
}
