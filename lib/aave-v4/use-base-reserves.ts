"use client";

// Aave V4 on Base: the hub page's /reserves answer, shared. The position
// page's reserve notice asks for it each time it mounts (`fetch: "mount"`),
// as it did before the answer was shared, so the flags are fresh after a
// client navigation. The position explanation asks only when the store is
// empty or older than STALE_MS (`fetch: "stale"`): where the notice is
// mounted the two make one request, and where it is not (a stale chain
// read) the pane never states terms left from an earlier page. A request
// already in flight is not repeated; a failed one leaves the last answer in
// place, and the next ask tries again. The first render, on the server and
// in the browser, holds null.

import { useEffect, useState } from "react";

/** One reserve's flags and liquidation terms, as rails-server's
 *  routes/baseAaveV4.ts `/reserves` serves them. */
export interface AaveV4BaseReserveRow {
  spoke: string;
  reserveId: number;
  symbol: string | null;
  paused: boolean;
  frozen: boolean;
  registryPaused?: boolean | null;
  /** 10,000 = 100%: 10,500 is a 5% bonus at its maximum. */
  maxLiquidationBonusBps?: number | null;
  liquidationFeeBps?: number | null;
  /** The spoke's standing at the hub for this reserve: an inactive or a
   *  halted spoke stops its liquidations. */
  spokeActive?: boolean | null;
  spokeHalted?: boolean | null;
}

/** One spoke's liquidation configuration. */
export interface AaveV4BaseSpokeRow {
  spoke: string;
  name: string;
  targetHealthFactor: number;
  healthFactorForMaxBonus: number;
  /** 10,000 = 100%: the share of the maximum bonus paid at a health factor of 1. */
  liquidationBonusFactorBps: number;
}

export interface AaveV4BaseReserves {
  spokes: AaveV4BaseSpokeRow[];
  reserves: AaveV4BaseReserveRow[];
}

/** An answer older than this is asked again by a pane that only listens:
 *  the route's own cache age (max-age=60). */
export const STALE_MS = 60_000;

type Entry = {
  data: AaveV4BaseReserves | null;
  at: number;
  inFlight: boolean;
  listeners: Set<() => void>;
};
const store = new Map<string, Entry>();

function entryOf(apiRoot: string): Entry {
  let e = store.get(apiRoot);
  if (!e) {
    e = { data: null, at: 0, inFlight: false, listeners: new Set() };
    store.set(apiRoot, e);
  }
  return e;
}

/** Ask for the answer under `apiRoot`: on `"mount"` always, on `"stale"`
 *  only where the store is empty or older than STALE_MS; never while a
 *  request is in flight. Resolves when the request settles (at once when
 *  none is made). */
export function askAaveV4BaseReserves(apiRoot: string, mode: "mount" | "stale", now = Date.now()): Promise<void> {
  const e = entryOf(apiRoot);
  if (e.inFlight) return Promise.resolve();
  if (mode === "stale" && e.data != null && now - e.at < STALE_MS) return Promise.resolve();
  e.inFlight = true;
  return fetch(`${apiRoot}/reserves`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d: Partial<AaveV4BaseReserves> | null) => {
      if (!d?.reserves) return;
      e.data = { spokes: d.spokes ?? [], reserves: d.reserves };
      e.at = Date.now();
      e.listeners.forEach((l) => l());
    })
    .catch(() => {})
    .finally(() => {
      e.inFlight = false;
    });
}

/** The answer the store holds under `apiRoot`, or null. On `"stale"` an
 *  answer older than STALE_MS is not handed back: the pane waits for its own
 *  ask rather than state terms left from an earlier page. */
export function heldAaveV4BaseReserves(
  apiRoot: string,
  mode: "mount" | "stale" = "mount",
  now = Date.now(),
): AaveV4BaseReserves | null {
  const e = store.get(apiRoot);
  if (!e?.data) return null;
  return mode === "stale" && now - e.at >= STALE_MS ? null : e.data;
}

/** The /reserves answer under `apiRoot`: null on the first render and
 *  until an answer is held. Null `apiRoot` reads nothing. */
export function useAaveV4BaseReserves(
  apiRoot: string | null,
  opts: { fetch: "mount" | "stale" },
): AaveV4BaseReserves | null {
  const [data, setData] = useState<AaveV4BaseReserves | null>(null);
  useEffect(() => {
    if (!apiRoot) {
      setData(null);
      return;
    }
    const e = entryOf(apiRoot);
    const on = () => setData(heldAaveV4BaseReserves(apiRoot, opts.fetch));
    e.listeners.add(on);
    on();
    void askAaveV4BaseReserves(apiRoot, opts.fetch);
    return () => {
      e.listeners.delete(on);
    };
  }, [apiRoot, opts.fetch]);
  return data;
}
