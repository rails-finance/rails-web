// The words of a timeline's notice while a rail map route filters it
// (ui-jobs 947; components/shared/rail-map/route-filter.tsx). `total` is the
// route's count as the map gives it, `shown` those among the rows loaded.

/** The notice's words before its controls: the route's transactions the
 *  timeline shows, of the route's whole count, and, where some are older
 *  than the rows loaded, how many. */
export function railRouteFilterWords(shown: number, total: number, route: string | null, mapName: string): string {
  const n = (x: number) => x.toLocaleString("en-US");
  const txs = (x: number) => (x === 1 ? "transaction" : "transactions");
  const on = `on the ${mapName}’s ${route ? `${route} route` : "route"}`;
  if (shown >= total) return `The timeline shows the ${n(total)} ${txs(total)} ${on}.`;
  const rest = total - shown;
  if (shown === 0)
    return `The timeline shows none of the ${n(total)} ${txs(total)} ${on}; ${rest === 1 ? "it is" : "they are"} older than the rows loaded.`;
  return `The timeline shows ${n(shown)} of the ${n(total)} ${txs(total)} ${on}; the other ${n(rest)} ${rest === 1 ? "is" : "are"} older than the rows loaded.`;
}
