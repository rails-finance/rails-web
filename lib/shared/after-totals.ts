// The position after an event from the totals its Figures state, or why there
// is none (lib/shared/after-event.ts).

import type { Provenance } from "@/components/shared/provenance";
import type { AfterRead, AfterSide } from "@/lib/shared/after-event";
import { listWords } from "@/lib/shared/flows-sum";
import type { FlowSide } from "@/lib/shared/flows-timeline";

/** Why the Chart keeps the day's close. */
export const UNSEEN_DEBT = "a debt its events do not show";
export const NO_TOTAL = "its Figures state no total";

/** A side as its Figures' total states it: the total of the priced assets
 *  alone where that is what it is, the others listed with no dollars. */
type Total =
  | { none: string }
  | { text: unknown; info?: Provenance; cents?: number; partial?: { cents: number; words: string } };

/** Both sides from their Figures' totals, or why there is none: a debt the
 *  events miss, then an asset with no price. */
export function afterTotals(
  totals: Record<FlowSide, { total: Total; assets: AfterSide["assets"] }>,
  debtMissing = false,
): AfterRead {
  if (debtMissing) return { status: "none", why: UNSEEN_DEBT };
  const sides = {} as Record<FlowSide, AfterSide>;
  for (const side of ["collateral", "debt"] as const) {
    const { total, assets } = totals[side];
    const usd = "none" in total ? undefined : (total.cents ?? total.partial?.cents);
    if ("none" in total || usd == null || !total.info) {
      const unpriced = [...new Set(assets.filter((a) => a.usd == null).map((a) => a.symbol))];
      return { status: "none", why: unpriced.length > 0 ? `no price for ${listWords(unpriced)}` : NO_TOTAL };
    }
    const without = total.partial?.words;
    sides[side] = without
      ? { usd, prov: { ...total.info, summary: `${total.info.summary} The figure is ${without}.` }, without, assets }
      : { usd, prov: total.info, assets };
  }
  return { status: "ready", sides };
}
