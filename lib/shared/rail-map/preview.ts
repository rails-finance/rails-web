// A hover previews the press (Miles, 21 Dec 2026): the part under a mouse
// pointer is shown as a press of it would show it, until something is
// pressed. Leaving a part holds its preview a moment, so crossing from one
// line to the next switches straight over and the map does not flicker
// through rest. A part a click has just unpressed previews nothing until the
// pointer leaves it or comes onto another.

/** How long a preview holds after the pointer leaves its part, and the fade
 *  between one view and the next. */
export const PREVIEW_MS = 120;

/** The part under the pointer (`sel`), whether the pointer has left it and
 *  the preview is holding (`held`), and whether a click has just unpressed
 *  it, so it previews nothing (`quiet`). */
export interface RailPreview {
  sel: string | null;
  held: boolean;
  quiet: boolean;
}

export const PREVIEW_REST: RailPreview = { sel: null, held: false, quiet: false };

export type RailPreviewEvent =
  /** The pointer came onto a part that presses. */
  | { type: "enter"; sel: string }
  /** The pointer left it, for the map's ground or outside the map. */
  | { type: "leave" }
  /** The hold ran out. */
  | { type: "expire" }
  /** A click unpressed the part under the pointer. */
  | { type: "unpress" };

export function railPreviewStep(p: RailPreview, e: RailPreviewEvent): RailPreview {
  switch (e.type) {
    case "enter":
      // Back on a part after leaving it, or onto another: previewed.
      return p.sel === e.sel && !p.held ? p : { sel: e.sel, held: false, quiet: false };
    case "leave":
      return p.sel == null || p.held ? p : { ...p, held: true };
    case "expire":
      return p.held ? PREVIEW_REST : p;
    case "unpress":
      return p.sel == null ? p : { sel: p.sel, held: false, quiet: true };
  }
}

/** The part the map shows as chosen: the pressed one, else the previewed
 *  one unless it takes no press (`inert`). */
export function railShownSelect(pressed: string | null, p: RailPreview, inert?: readonly string[]): string | null {
  if (pressed != null) return pressed;
  if (p.sel == null || p.quiet || inert?.includes(p.sel)) return null;
  return p.sel;
}
