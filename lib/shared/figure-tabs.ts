// The second row of tabs under Figures (components/shared/event-pane.tsx):
// the event's sheet as it stands closed, then one tab per part with its
// breakdown always drawn. A protocol names the parts its sheets state (`PositionParts.figureTabs`); this file owns
// their names and order, and reads the open one from the link or the visit.

export type FigurePart = "collateral" | "debt" | "risk";
export type FigureTab = "overview" | FigurePart;

/** Every part: a lending or CDP family's sheet. */
export const FIGURE_PARTS: readonly FigurePart[] = ["collateral", "debt", "risk"];

const TABS: { key: FigureTab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "collateral", label: "Collateral" },
  { key: "debt", label: "Debt" },
  { key: "risk", label: "Risk and limits" },
];

/** The row's tabs for a protocol that states `parts`. */
export const figureTabsOf = (parts: readonly FigurePart[]) =>
  TABS.filter((t) => t.key === "overview" || parts.includes(t.key));

/** What a tab says of a row whose sheet holds nothing for it. */
export const NO_PART: Record<FigurePart, string> = {
  collateral: "This row has no collateral figures.",
  debt: "This row has no debt figures.",
  risk: "This row has no risk or limit figures.",
};

/** What a part's tab says of a row whose figures are not a sheet. */
export const NOT_SPLIT = "This row’s figures are under Overview.";

const PARAM = "figures";
const HELD = "rails:figure-tab";

const asked = (v: string | null, parts: readonly FigurePart[]): FigureTab | null =>
  figureTabsOf(parts).find((t) => t.key === v)?.key ?? null;

/** The tab a link asks for; null where it asks for none this protocol has. */
export const linkedFigureTab = (search: string, parts: readonly FigurePart[]): FigureTab | null =>
  asked(new URLSearchParams(search).get(PARAM), parts);

/** The query with the tab in it: the param stands only while Figures is open
 *  on a tab other than Overview. */
export function figureTabSearch(search: string, tab: FigureTab | null): string {
  const sp = new URLSearchParams(search);
  if (tab == null || tab === "overview") sp.delete(PARAM);
  else sp.set(PARAM, tab);
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

/** The tab last opened in this browser tab. */
export function heldFigureTab(parts: readonly FigurePart[]): FigureTab | null {
  try {
    return asked(sessionStorage.getItem(HELD), parts);
  } catch {
    return null;
  }
}
export function holdFigureTab(tab: FigureTab): void {
  try {
    sessionStorage.setItem(HELD, tab);
  } catch {
    /* no storage: the tab holds while the page is open */
  }
}
