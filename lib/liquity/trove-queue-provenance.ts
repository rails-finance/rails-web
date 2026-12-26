// Receipts for a Liquity V2 Trove's place in its branch's redemption queue, the
// overview's "Debt in front" and "Troves in front".
//
// Derivation (rails-server liquity-debt-in-front-fetcher): the branch's troves
// are read in ascending rate order from MultiTroveGetter
// .getDebtPerInterestRateAscending; every entry at a rate ≤ this trove's is
// summed and counted, then this trove's entire debt and its one place are
// taken back out. The Trove TroveManager.lastZombieTroveId names, the one dormant
// Trove a redemption takes before the list, is added with one place when it has
// debt. All reads are at the latest block.

import type { Provenance } from "@/components/shared/provenance";

// State: a view at the latest block, which Rails's backend calls. One via
// segment, since an embedded receipt drops a leading custody segment.
const DIF_VIA = "MultiTroveGetter.getDebtPerInterestRateAscending() at the latest block, read by Rails's backend";

/** Receipt for the debt-in-front figure — the branch debt redeemed before
 *  this trove is touched. */
export function troveDebtInFrontProv(collateralType: string): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    summary: `Debt in front — the combined BOLD debt, interest included, of the other ${collateralType} troves that pay this trove's interest rate or less, and of the branch's last dormant Trove (lastZombieTroveId) when it has debt. A redemption takes that dormant Trove first, then the lowest-rate troves, so it works through this debt on its way to this trove.`,
    formula: "Σ entireDebt of same-branch troves at rate ≤ this trove's + lastZombieTroveId's entireDebt",
    contract: { name: "MultiTroveGetter" },
    via: DIF_VIA,
  };
}

/** Receipt for the troves-ahead count — the queue behind the debt-in-front
 *  figure. */
export function troveTrovesAheadProv(collateralType: string): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    summary: `Troves ahead — the number of other ${collateralType} troves that pay this trove's interest rate or less, and the branch's last dormant Trove when it has debt. A redemption reaches them first.`,
    formula: "count of same-branch troves at rate ≤ this trove's, + 1 for lastZombieTroveId with debt",
    contract: { name: "MultiTroveGetter" },
    via: DIF_VIA,
  };
}
