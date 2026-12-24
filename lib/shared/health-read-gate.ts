// When a page's health view starts its block reads (hooks/useFlowsHealth.ts,
// hooks/useLlamalendFlows.ts), up to 60 a visit. The health line is drawn only on
// the price chart, so a page that defers starts them once its reader asks: by the
// chart's liquidation price button (hooks/usePriceLevels.ts), or by opening the
// Lifetime flows panel's charts (components/shared/lifetime-flows-panel.tsx).
// Nothing about the life starts them. Once started the reads are kept: the
// caller latches the answer.

/** Whether the health view's reads may start now. `chartsShown` undefined: the
 *  page does not defer. */
export const healthReadsWanted = (chartsShown: boolean | undefined): boolean => chartsShown !== false;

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
