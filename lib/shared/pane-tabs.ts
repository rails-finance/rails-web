// Which of the pane's tabs a position has (components/shared/event-pane.tsx;
// rails-ops reference/app-anatomy.md Z3.1). A tab with no part is left out; one
// whose part is still read, failed, or stands empty on this life keeps its
// place and says why.

export type PaneTab = "chart" | "flows" | "activity" | "explanation" | "figures" | "map";

/** What a tab has to draw: its part, a reason it is empty, or no part. */
export type PanePart = "drawn" | "none" | { why: string };

export interface PaneParts {
  chart: PanePart;
  flows: PanePart;
}

/** What the Chart and Flows tabs have where the flow history is not drawn. */
export const FLOWS_PARTS = {
  /** The protocol draws no flows, or the position has none. */
  none: { chart: "none", flows: "none" },
  reading: { chart: { why: "Reading the history…" }, flows: { why: "Reading the history…" } },
  failed: {
    chart: { why: "No chart is drawn, because the history was not read. Reload to try again." },
    flows: { why: "No flows are drawn, because the history was not read. Reload to try again." },
  },
  /** The page holds no position to draw them for. */
  unread: {
    chart: { why: "No chart is drawn, because the position is not read." },
    flows: { why: "No flows are drawn, because the position is not read." },
  },
} as const satisfies Record<string, PaneParts>;

/** Whether the position has the tab. The activity series runs on the chart's
 *  axis, so it goes with the chart. */
export function hasPaneTab(tab: PaneTab, parts: PaneParts): boolean {
  if (tab === "chart" || tab === "activity") return parts.chart !== "none";
  return tab !== "flows" || parts.flows !== "none";
}

/** The tab that shows: the one asked for, or the first the position has. */
export function shownPaneTab(asked: PaneTab, parts: PaneParts): PaneTab {
  if (hasPaneTab(asked, parts)) return asked;
  return hasPaneTab("chart", parts) ? "chart" : hasPaneTab("flows", parts) ? "flows" : "explanation";
}

/** Why the tab stands empty, or null. */
export function paneWhy(tab: PaneTab, parts: PaneParts): string | null {
  const part = tab === "flows" ? parts.flows : tab === "chart" || tab === "activity" ? parts.chart : null;
  return typeof part === "object" && part ? part.why : null;
}
