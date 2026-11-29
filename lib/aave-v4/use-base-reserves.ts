"use client";

// Aave V4 on Base: the hub page's /reserves answer, shared. The position
// page's reserve notice asks for it each time it mounts (`fetch: true`), as
// it did before the answer was shared, so the flags are fresh after a
// client navigation; the position explanation only listens (`fetch: false`),
// so it states the liquidation terms (ui-jobs 908) where the notice has read
// them and adds no request of its own. A failed request leaves the last
// answer in place and the next mount asks again.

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

type Entry = { data: AaveV4BaseReserves | null; inFlight: boolean; listeners: Set<() => void> };
const store = new Map<string, Entry>();

function entryOf(apiRoot: string): Entry {
  let e = store.get(apiRoot);
  if (!e) {
    e = { data: null, inFlight: false, listeners: new Set() };
    store.set(apiRoot, e);
  }
  return e;
}

function ask(apiRoot: string, e: Entry) {
  if (e.inFlight) return;
  e.inFlight = true;
  fetch(`${apiRoot}/reserves`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d: Partial<AaveV4BaseReserves> | null) => {
      if (!d?.reserves) return;
      e.data = { spokes: d.spokes ?? [], reserves: d.reserves };
      e.listeners.forEach((l) => l());
    })
    .catch(() => {})
    .finally(() => {
      e.inFlight = false;
    });
}

/** The /reserves answer under `apiRoot`, null until it lands. `fetch: false`
 *  waits for another reader's request. Null `apiRoot` reads nothing. */
export function useAaveV4BaseReserves(apiRoot: string | null, opts: { fetch: boolean }): AaveV4BaseReserves | null {
  const [data, setData] = useState<AaveV4BaseReserves | null>(() =>
    apiRoot ? (store.get(apiRoot)?.data ?? null) : null,
  );
  useEffect(() => {
    if (!apiRoot) {
      setData(null);
      return;
    }
    const e = entryOf(apiRoot);
    const on = () => setData(e.data);
    e.listeners.add(on);
    on();
    if (opts.fetch) ask(apiRoot, e);
    return () => {
      e.listeners.delete(on);
    };
  }, [apiRoot, opts.fetch]);
  return data;
}
