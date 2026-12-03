"use client";

// A timeline filtered to one rail map route's transactions (ui-jobs 938,
// 947): a map route's "N tx in the timeline →" lands on a page's timeline
// with the route in its query (`?box=route:<id>`), the page resolves it to
// the route's transactions, and the timeline hides the other rows after
// numbering, as the Place axis does. Polaris's pETH account resolves it from
// its answer (lib/polaris/peth-hub.ts); a Liquity V2 Trove or deposit page
// from the rail answer of the map's address (lib/liquity-v2/rail-map.ts
// `liquityRouteTxs`).

import { useCallback, useMemo, useState } from "react";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";

/** The timeline's notice while a map route filters it. */
export function RailRouteFilterNotice({
  count,
  mapName,
  anatomy,
  onClear,
}: {
  count: number;
  /** "Polaris map", "Liquity V2 map". */
  mapName: string;
  anatomy: string;
  onClear: () => void;
}) {
  return (
    <p className="text-sm text-rb-500" data-map-filter-box="" data-anatomy={anatomy}>
      The timeline shows the {count.toLocaleString("en-US")} {count === 1 ? "transaction" : "transactions"} of the{" "}
      {mapName}&rsquo;s route.{" "}
      <button type="button" className={`${INLINE_LINK} cursor-pointer`} onClick={onClear}>
        Clear filter
      </button>
    </p>
  );
}

/** A page's filter by a route's transactions, resolved on the server:
 *  the ids to hide, the transactions still shown, and the clear, which drops
 *  `params` from the URL. Null and no clear where nothing filters. */
export function useRailRouteFilter(
  events: readonly { id: string; txHash?: string | null }[],
  initial: readonly string[] | null | undefined,
  params: readonly string[],
): { hideIds: ReadonlySet<string> | null; shown: number; clear: (() => void) | undefined } {
  const [txs, setTxs] = useState<readonly string[] | null>(initial && initial.length > 0 ? initial : null);
  const on = useMemo(() => (txs ? new Set(txs.map((t) => t.toLowerCase())) : null), [txs]);
  const hideIds = useMemo(
    () => (on ? new Set(events.filter((e) => !e.txHash || !on.has(e.txHash.toLowerCase())).map((e) => e.id)) : null),
    [events, on],
  );
  const shown = useMemo(
    () =>
      on ? new Set(events.flatMap((e) => (e.txHash && on.has(e.txHash.toLowerCase()) ? [e.txHash] : []))).size : 0,
    [events, on],
  );
  const key = params.join(",");
  const clear = useCallback(() => {
    setTxs(null);
    const url = new URL(window.location.href);
    for (const p of key.split(",")) url.searchParams.delete(p);
    window.history.replaceState(window.history.state, "", url);
  }, [key]);
  return { hideIds, shown, clear: on ? clear : undefined };
}
