// Receipts for a Liquity V2 Trove's place in its branch's redemption queue, the
// overview's "Debt in front", its share of the queue, "Troves in front" and a
// dormant Trove's "Redemption".
//
// Derivation (rails-server liquity-debt-in-front-fetcher): the branch's Troves
// are read in ascending rate order from MultiTroveGetter
// .getDebtPerInterestRateAscending; every entry at a rate ≤ this Trove's is
// summed and counted, then this Trove's entire debt and its one place are
// taken back out. The Trove TroveManager.lastZombieTroveId names, the one dormant
// Trove a redemption takes before the list, is added with one place when it has
// debt. All reads are at the latest block.

import { TROVE_NOTES } from "@/lib/liquity/receipt-notes";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import { TROVE_MANAGER } from "@/lib/liquity/event-provenance";
import { sumRows } from "@/lib/shared/sum-receipt";
import { formatExact } from "@/lib/utils/format";

// State: a view at the latest block, which Rails's backend calls. One via
// segment, since an embedded receipt drops a leading custody segment.
const DIF_VIA = "MultiTroveGetter.getDebtPerInterestRateAscending() at the latest block, read by Rails's backend";

/** Receipt for the debt-in-front figure — the branch debt redeemed before
 *  this Trove is touched. */
export function troveDebtInFrontProv(collateralType: string, trovesAhead: number | null): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: TROVE_NOTES.debtInFront,
    summary: `Debt in front — the combined BOLD debt, interest included, of the other ${collateralType} Troves that pay this Trove's interest rate or less, and of the branch's last dormant Trove (lastZombieTroveId) when it has debt. A redemption takes that dormant Trove first, then the lowest-rate Troves, so it works through this debt on its way to this Trove.`,
    formula: "Σ entireDebt of the Troves in front",
    inputs: sumRows({ events: trovesAhead, of: "Troves", within: "one read" }),
    contract: { name: "MultiTroveGetter" },
    via: DIF_VIA,
  };
}

/** Receipt for the Troves in front count — the queue behind the debt-in-front
 *  figure. */
export function troveTrovesAheadProv(collateralType: string, trovesAhead: number): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: TROVE_NOTES.trovesInFront,
    summary: `Troves in front — the number of other ${collateralType} Troves that pay this Trove's interest rate or less, and the branch's last dormant Trove when it has debt. A redemption reaches them first.`,
    formula: "count(Troves in front)",
    inputs: sumRows({ events: trovesAhead, of: "Troves", within: "one read" }),
    contract: { name: "MultiTroveGetter" },
    via: DIF_VIA,
  };
}

/** Receipt for the share of the queue in front: the debt in front over the
 *  branch's whole debt, both from the one read. */
export function troveQueueShareProv(collateralType: string, vals: { debtInFront: number; total: number }): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: TROVE_NOTES.shareInFront,
    summary: `Share of the queue in front — the debt in front divided by the ${collateralType} branch's whole debt. The larger the share, the more BOLD must be redeemed before a redemption reaches this Trove.`,
    formula: "debt in front ÷ branch debt",
    contract: { name: "MultiTroveGetter" },
    via: `${DIF_VIA}, and TroveManager.getEntireBranchDebt()`,
    inputs: [
      {
        label: "debt in front",
        value: `${formatExact(vals.debtInFront)} BOLD`,
        kind: "chain-derived",
        pclass: "state",
      },
      { label: "branch debt", value: `${formatExact(vals.total)} BOLD`, kind: "chain", pclass: "state" },
    ],
  };
}

/** Receipt for how a redemption treats a dormant Trove, on Liquity V2 and its
 *  forks. `read`: the branch's TroveManager and how it was read. `dormant`: the
 *  deployment's name for a Trove under the minimum debt ("zombie position"), and
 *  its note for one that owes nothing. */
export function dormantRedemptionProv(
  read: Pick<Provenance, "contract" | "via" | "verify">,
  owes = true,
  dormant: { noun: string; noDebt: ReceiptNote } = { noun: "dormant Trove", noDebt: TROVE_NOTES.dormantNoDebt },
): Provenance {
  return {
    ...read,
    kind: "chain-derived",
    pclass: "state",
    words: owes ? TROVE_NOTES.dormantNext : dormant.noDebt,
    summary: `How a redemption treats this ${dormant.noun}. The TroveManager holds one ${dormant.noun} as lastZombieTroveId. The next redemption on the branch takes that Trove first while it has debt, and reaches no other ${dormant.noun}.`,
    rule: owes
      ? "lastZombieTroveId is this Trove's ID, and its debt is above 0."
      : "Its debt is 0, so no redemption reaches it.",
  };
}

/** The same on Liquity V2, whose queue read carries the ID. */
export function troveRedemptionProv(collateralType: string, owes: boolean): Provenance {
  const read = {
    contract: { name: "TroveManager", address: TROVE_MANAGER[collateralType.toLowerCase()] },
    via: "TroveManager.lastZombieTroveId() at the latest block, read by Rails's backend",
  };
  return dormantRedemptionProv(
    owes ? read : { ...read, via: "TroveManager.getLatestTroveData(): entireDebt, at the latest block" },
    owes,
  );
}
