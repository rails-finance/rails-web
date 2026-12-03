// The words of a timeline's notice while a rail map route filters it
// (ui-jobs 947; components/shared/rail-map/route-filter.tsx). `total` is the
// route's count as the map gives it, `shown` those among the rows loaded.

/** The notice's words before its controls: the route's transactions the
 *  timeline shows, of the route's whole count, and, where some are not
 *  loaded yet, how many. */
export function railRouteFilterWords(
  shown: number,
  total: number,
  route: string | null,
  mapName: string,
  /** The words in place of "on the <map>’s <route> route" (Polaris's
   *  "through the Polaris map’s Swap router", ui-jobs 955). */
  onWords?: string,
): string {
  const n = (x: number) => x.toLocaleString("en-US");
  const txs = (x: number) => (x === 1 ? "transaction" : "transactions");
  const on = onWords ?? `on the ${mapName}’s ${route ? `${route} route` : "route"}`;
  if (shown >= total) return `The timeline shows the ${n(total)} ${txs(total)} ${on}.`;
  const rest = total - shown;
  if (shown === 0)
    return total === 1
      ? `The timeline does not show the transaction ${on}; it is not loaded yet.`
      : `The timeline shows none of the ${n(total)} ${txs(total)} ${on}; they are not loaded yet.`;
  return `The timeline shows ${n(shown)} of the ${n(total)} ${txs(total)} ${on}; ${rest === 1 ? "one more is" : `the other ${n(rest)} are`} not loaded yet.`;
}
