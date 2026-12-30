// Which of the pane's tabs a position has (components/shared/event-pane.tsx;
// rails-ops reference/app-anatomy.md Z3.1). A tab with no part is left out; one
// whose part is still read, failed, or stands empty on this life keeps its
// place and says why.

import type { ReadWait } from "@/lib/shared/read-wait";

export type PaneTab = "figures" | "chart" | "activity" | "map";

/** What a tab has to draw: its part, a reason it is empty with what reads it
 *  again, or no part. */
export interface PaneWhy {
  why: string;
  again?: () => void;
  /** Its read is still to be answered. */
  wait?: ReadWait;
}
export type PanePart = "drawn" | "none" | PaneWhy;

export interface PaneParts {
  chart: PanePart;
  flows: PanePart;
}

const HISTORY_WAS = "the history was";

/** A failed read with no other ask than a reload, or none where a reload reads
 *  the same (`noReload`). */
export const failedParts = (unread = HISTORY_WAS, noReload = false): PaneParts => {
  const again = noReload ? "" : " Reload to try again.";
  return {
    chart: { why: `No chart is drawn, because ${unread} not read.${again}` },
    flows: { why: `No flows are drawn, because ${unread} not read.${again}` },
  };
};

/** What the Chart tab, and the flows over its chart, have where the flow history is not drawn. */
export const FLOWS_PARTS = {
  /** The protocol draws no flows, or the position has none. */
  none: { chart: "none", flows: "none" },
  reading: { chart: { why: "Reading the history…" }, flows: { why: "Reading the history…" } },
  failed: failedParts(),
  /** The page holds no position to draw them for. */
  unread: {
    chart: { why: "No chart is drawn, because the position is not read." },
    flows: { why: "No flows are drawn, because the position is not read." },
  },
} as const satisfies Record<string, PaneParts>;

/** A failed read that the chart's tab can make again; `unread` what was not
 *  read ("the collateral's prices were"). */
export function withRetry(parts: PaneParts, again: () => void, unread = HISTORY_WAS, wait?: ReadWait): PaneParts {
  const { chart, flows } = parts;
  if (typeof chart === "string") return parts;
  const not = wait ? "not read yet" : "not read";
  return {
    chart: { why: `No chart is drawn, because ${unread} ${not}.`, again, wait },
    flows: typeof flows === "string" ? flows : { why: `No flows are drawn, because ${unread} ${not}.` },
  };
}

/** Whether the position has the tab. The activity series runs on the chart's
 *  axis, so it goes with the chart. */
export function hasPaneTab(tab: PaneTab, parts: PaneParts): boolean {
  return (tab !== "chart" && tab !== "activity") || parts.chart !== "none";
}

/** The tab that shows: the one asked for, or Figures, which every position has.
 *  With none asked for, Chart, where the life is drawn in it, being read or can
 *  be read again. A life of one day has the price alone there. */
export function shownPaneTab(asked: PaneTab | null, parts: PaneParts): PaneTab {
  if (asked) return hasPaneTab(asked, parts) ? asked : "figures";
  const { chart, flows } = parts;
  const opens =
    typeof chart === "string"
      ? chart === "drawn" && flows === "drawn"
      : chart.again != null || chart.why === FLOWS_PARTS.reading.chart.why;
  return opens ? "chart" : "figures";
}

/** Why the tab stands empty, or null. */
export function paneWhy(tab: PaneTab, parts: PaneParts): PaneWhy | null {
  const part = tab === "chart" || tab === "activity" ? parts.chart : null;
  return typeof part === "object" && part ? part : null;
}
