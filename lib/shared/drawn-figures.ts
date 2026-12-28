// The exact figure behind each value a page draws, by the element that draws
// it: `Prov` records how to read it, and an export reads it at the press
// (lib/shared/overview-markdown.ts).

export interface DrawnFigure {
  /** Every digit held, or the drawn text where the value has no exact form. */
  exact: string;
  symbol: string | null;
}

const figures = new WeakMap<Element, DrawnFigure | (() => DrawnFigure)>();

export function recordFigure(el: Element | null, figure: DrawnFigure | (() => DrawnFigure)): void {
  if (el) figures.set(el, figure);
}

/** What `el` draws, from its `Prov` or the stamp `AssetAmount` puts on it. */
export function drawnFigure(el: Element): DrawnFigure | null {
  const stamped = el.getAttribute("data-prov-exact");
  if (stamped != null) return { exact: stamped, symbol: el.getAttribute("data-prov-symbol") };
  const figure = figures.get(el);
  return typeof figure === "function" ? figure() : (figure ?? null);
}
