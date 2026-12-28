"use client";

// A Liquity V2 branch's collateral price per UTC day (/api/liquity-v2/prices/daily,
// rails-server-onboarding `0d5aba1`): the last price any Trove's operation
// recorded on the branch each day, `[day, usd, block?]` ascending. The Lifetime flows
// panel values a Trove's collateral between its events at it
// (lib/shared/liquity-flows.ts); Liquity V1 reads the WETH branch's for ETH.
// `obs` is null while the read is on its way or where it failed (`settled`
// tells the two apart); the panel then keeps each event's price
// (`seriesCarry`). One read per branch and page load.

import { useEffect, useState } from "react";
import { liquityBranchObs, type DayObs } from "@/lib/shared/price-series";
import { usePageFixture } from "@/components/shared/page-fixture";

export type LiquityDailyBranch = "WETH" | "wstETH" | "rETH";

const cache = new Map<LiquityDailyBranch, Promise<DayObs[] | null>>();

function load(branch: LiquityDailyBranch): Promise<DayObs[] | null> {
  let p = cache.get(branch);
  if (!p) {
    p = fetch(`/api/liquity-v2/prices/daily?collateralType=${branch}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(liquityBranchObs)
      .catch(() => null);
    p.then((v) => {
      if (v == null) cache.delete(branch);
    });
    cache.set(branch, p);
  }
  return p;
}

export function useLiquityDailyPrices(branch: LiquityDailyBranch | null): {
  obs: DayObs[] | null;
  settled: boolean;
  /** Asked for and not answered: a fixture page asks for none. */
  failed: boolean;
} {
  const [state, setState] = useState<{ branch: LiquityDailyBranch; obs: DayObs[] | null } | null>(null);
  // A fixture page reads nothing live (components/shared/page-fixture.tsx):
  // the panel keeps each event's price, as after a failed read.
  const fixture = usePageFixture() != null;
  useEffect(() => {
    if (fixture || !branch) return;
    let live = true;
    load(branch).then((obs) => {
      if (live) setState({ branch, obs });
    });
    return () => {
      live = false;
    };
  }, [branch, fixture]);
  if (fixture || !branch) return { obs: null, settled: true, failed: false };
  const settled = state?.branch === branch;
  const obs = settled ? (state?.obs ?? null) : null;
  return { obs, settled, failed: settled && obs == null };
}

/** The daily branch for a Liquity V2 collateral symbol, or null. */
export function liquityDailyBranch(symbol: string | null | undefined): LiquityDailyBranch | null {
  const s = (symbol ?? "").toLowerCase();
  return s === "weth" ? "WETH" : s === "wsteth" ? "wstETH" : s === "reth" ? "rETH" : null;
}
