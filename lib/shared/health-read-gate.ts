// When a page's health view starts its block reads (hooks/useFlowsHealth.ts,
// hooks/useLlamalendFlows.ts), up to 60 a visit. The health line is drawn only on
// the price chart. A position page starts the reads when its reader presses the
// chart's liquidation price button (hooks/usePriceLevels.ts), whatever the
// account holds. A page on the older Lifetime flows panel has no such button
// (Compound V3's wallet page): it starts them when that chart can be seen:
// - the reader opened the charts (components/shared/lifetime-flows-panel.tsx
//   reports it through FlowsChartsShownContext);
// - the life draws the price chart without the toggle: its events fall on one
//   day or none (`flowsLife` "price", lib/shared/flows-combined.ts) or the chart
//   stands alone (`chartAlone`);
// - the timeline carries no asset price, so the health series is the only
//   price the panel has.
// Once started the reads are kept: the caller latches the answer.

const DAY_S = 86_400;

export interface HealthReadGateInput {
  /** The reader asked, or opened the charts. Undefined: the page does not defer. */
  chartsShown: boolean | undefined;
  /** The page has the older panel, and no button to ask by. */
  byPanel?: boolean;
  /** The page's events, by their timestamps (unix seconds). */
  eventTimes: readonly number[];
  /** The flows timeline, or null while it is read. */
  timeline: { chartAlone?: boolean; dailyPrices?: Record<string, readonly unknown[]> } | null;
}

/** Whether the health view's reads may start now. */
export function healthReadsWanted({ chartsShown, byPanel, eventTimes, timeline }: HealthReadGateInput): boolean {
  if (chartsShown === undefined || chartsShown) return true;
  if (!byPanel) return false;
  // The panel draws from the timeline: until it lands nothing is shown.
  if (!timeline) return false;
  if (timeline.chartAlone) return true;
  if (new Set(eventTimes.map((t) => Math.floor(t / DAY_S))).size <= 1) return true;
  return !Object.values(timeline.dailyPrices ?? {}).some((obs) => obs.length > 0);
}

/** Whether the asked-for reads are in: the replay carries their view, or says
 *  they gave none, or the page makes none. */
export function levelsRead(flows: {
  read?: string;
  noReader?: boolean;
  timeline: { health?: unknown; noLevels?: true } | null | undefined;
}): boolean {
  if (flows.read === "reading") return false;
  return flows.noReader === true || flows.timeline?.health != null || flows.timeline?.noLevels === true;
}
