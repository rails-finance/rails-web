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

interface HeldFigure {
  text?: unknown;
  value?: string;
}
interface HeldRow {
  amount?: HeldFigure;
  usd?: HeldFigure;
}
interface HeldSide {
  side: "collateral" | "debt";
  icons?: readonly string[];
  rows?: readonly unknown[];
  carry?: readonly HeldRow[];
  before?: HeldRow;
  assets?: readonly HeldRow[];
  total?: HeldFigure | { none: string };
  totalAmount?: HeldFigure;
}

/** A figure other than zero; one still being read draws no text, and counts. */
const some = (f: HeldFigure | { none: string } | undefined) =>
  f != null &&
  !("none" in f) &&
  (typeof f.text === "string" ? /[1-9]/.test(f.text) || /[1-9]/.test(f.value ?? "") : f.text != null);
const someRow = (r: HeldRow | undefined) => r != null && (some(r.amount) || some(r.usd));

/** A side the event moved, or that held something before it or after it. */
const heldSide = (s: HeldSide) =>
  !!s.rows?.length ||
  !!s.icons?.length ||
  some(s.total) ||
  some(s.totalAmount) ||
  someRow(s.before) ||
  !!s.carry?.some(someRow) ||
  !!s.assets?.some(someRow);

/** The parts a row's sheet has something to say of: a side that holds or held
 *  something, or that the event moved, and its risk or limits. */
export function heldParts(sheet: {
  sides: readonly HeldSide[];
  panels: readonly { panel: string; rows: readonly unknown[]; unread?: true }[];
}): FigurePart[] {
  return FIGURE_PARTS.filter((p) =>
    p === "risk"
      ? sheet.panels.some((x) => x.panel !== "to-date" && !x.unread && x.rows.length > 0)
      : sheet.sides.some((s) => s.side === p && heldSide(s)),
  );
}

/** The tab that stands open: the reader's, or Overview on a row that has no
 *  figures for it. `held` is null until the row's figures are drawn. */
export const shownFigureTab = (tab: FigureTab, held: readonly FigurePart[] | null): FigureTab =>
  tab === "overview" || held == null || held.includes(tab) ? tab : "overview";

const PARAM = "figures";
const HELD = "rails:figure-tab";

const asked = (v: string | null, parts: readonly FigurePart[]): FigureTab | null =>
  figureTabsOf(parts).find((t) => t.key === v)?.key ?? null;

/** The tab a link asks for; null where it asks for none this protocol has. */
export const linkedFigureTab = (search: string, parts: readonly FigurePart[]): FigureTab | null =>
  asked(new URLSearchParams(search).get(PARAM), parts);

/** The query with the tab in it: the param stands only while the reader has
 *  Figures open, as the pane opens on Chart without it. */
export function figureTabSearch(search: string, tab: FigureTab | null): string {
  const sp = new URLSearchParams(search);
  if (tab == null) sp.delete(PARAM);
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
