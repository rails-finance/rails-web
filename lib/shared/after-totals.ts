// The position after an event from the totals its Figures state, or why there
// is none (lib/shared/after-event.ts).

import type { Provenance } from "@/components/shared/provenance";
import type { AfterRead, AfterSide } from "@/lib/shared/after-event";
import { listWords } from "@/lib/shared/flows-sum";

/** A side as its Figures' total states it: the total of the priced assets
 *  alone where that is what it is, the others listed with no dollars. */
type Total = { none: string } | { text: unknown; info?: Provenance; cents?: number; partial?: { cents: number } };

interface TotalledSide {
  total: Total;
  assets: AfterSide["assets"];
}

/** The sides from their Figures' totals, or why there is none: a debt the
 *  events miss, then an asset with no price. */
export function afterTotals(totals: { collateral: TotalledSide; debt?: TotalledSide }, debtMissing = false): AfterRead {
  if (debtMissing) return { status: "none", why: "a debt is not listed" };
  const stated: AfterSide[] = [];
  for (const { total, assets } of totals.debt ? [totals.collateral, totals.debt] : [totals.collateral]) {
    const usd = "none" in total ? undefined : (total.cents ?? total.partial?.cents);
    if ("none" in total || usd == null || !total.info) {
      const unpriced = [...new Set(assets.filter((a) => a.usd == null).map((a) => a.symbol))];
      return { status: "none", why: unpriced.length > 0 ? `no price for ${listWords(unpriced)}` : "no total stated" };
    }
    stated.push({ usd, prov: total.info, assets });
  }
  const [collateral, debt] = stated;
  return { status: "ready", sides: { collateral, ...(debt ? { debt } : {}) } };
}
