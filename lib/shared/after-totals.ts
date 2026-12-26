// The position after an event from the totals its Figures state, or why there
// is none (lib/shared/after-event.ts).

import type { Provenance } from "@/components/shared/provenance";
import type { AfterRead, AfterSide } from "@/lib/shared/after-event";
import { listWords } from "@/lib/shared/flows-sum";

/** Why the Chart keeps the day's close. */
export const UNSEEN_DEBT = "a debt its events do not show";
export const NO_TOTAL = "its Figures state no total";

/** A side as its Figures' total states it: the total of the priced assets
 *  alone where that is what it is, the others listed with no dollars. */
type Total =
  | { none: string }
  | { text: unknown; info?: Provenance; cents?: number; partial?: { cents: number; words: string } };

interface TotalledSide {
  total: Total;
  assets: AfterSide["assets"];
}

/** The sides from their Figures' totals, or why there is none: a debt the
 *  events miss, then an asset with no price. */
export function afterTotals(totals: { collateral: TotalledSide; debt?: TotalledSide }, debtMissing = false): AfterRead {
  if (debtMissing) return { status: "none", why: UNSEEN_DEBT };
  const stated: AfterSide[] = [];
  for (const { total, assets } of totals.debt ? [totals.collateral, totals.debt] : [totals.collateral]) {
    const usd = "none" in total ? undefined : (total.cents ?? total.partial?.cents);
    if ("none" in total || usd == null || !total.info) {
      const unpriced = [...new Set(assets.filter((a) => a.usd == null).map((a) => a.symbol))];
      return { status: "none", why: unpriced.length > 0 ? `no price for ${listWords(unpriced)}` : NO_TOTAL };
    }
    const without = total.partial?.words;
    stated.push(
      without
        ? { usd, prov: { ...total.info, summary: `${total.info.summary} The figure is ${without}.` }, without, assets }
        : { usd, prov: total.info, assets },
    );
  }
  const [collateral, debt] = stated;
  return { status: "ready", sides: { collateral, ...(debt ? { debt } : {}) } };
}
