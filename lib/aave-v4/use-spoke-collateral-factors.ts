"use client";

import { useEffect, useState } from "react";
import { fetchAaveV4Hubs, type AaveV4HubsResponse } from "@/lib/api/fetch-aave-v4-hubs";

// The hubs payload carries each (hub, spoke, asset) line's collateral factor,
// the one the spoke sets at its current config key (stored with its block by
// rails-server's Aave V4 refresher, `ltBlock`). One request per page load.
let hubs: Promise<AaveV4HubsResponse | null> | null = null;

/** A spoke's factors by token, `useSpokeCollateralFactors`'s rule. */
export function factorsOnSpoke(
  lines: readonly Pick<AaveV4HubsResponse["lines"][number], "spokeName" | "symbol" | "lt">[],
  spokeName: string,
): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lines) {
    if (l.spokeName !== spokeName) continue;
    // No factor on one hub differs from a factor on another.
    const lt = l.lt != null && l.lt > 0 ? l.lt : 0;
    const had = m.get(l.symbol);
    m.set(l.symbol, had == null || had === lt ? lt : NaN);
  }
  for (const [symbol, lt] of m) if (!(lt > 0)) m.delete(symbol);
  return m;
}

/** Each asset's collateral factor on a spoke (by display name), as a fraction.
 *  Empty until the read lands, and on a failed read. A token whose hubs set
 *  different factors has none here: its name alone does not say which. */
export function useSpokeCollateralFactors(spokeName: string | undefined): Map<string, number> {
  const [out, setOut] = useState<Map<string, number>>(() => new Map());
  useEffect(() => {
    if (!spokeName) return;
    let live = true;
    if (!hubs) {
      hubs = fetchAaveV4Hubs().catch(() => null);
      hubs.then((v) => {
        if (v == null) hubs = null;
      });
    }
    hubs.then((v) => {
      if (!live || !v) return;
      setOut(factorsOnSpoke(v.lines, spokeName));
    });
    return () => {
      live = false;
    };
  }, [spokeName]);
  return out;
}
