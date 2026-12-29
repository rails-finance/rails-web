// The position after an event from the totals its Figures state, or why there
// is none (lib/shared/after-event.ts).

import type { Provenance } from "@/components/shared/provenance";
import type { AfterRead, AfterSide } from "@/lib/shared/after-event";
import { listWords } from "@/lib/shared/flows-sum";
import type { FlowModel } from "@/lib/shared/flows-timeline";

/** Why the Chart keeps the day's close: a clause that ends its sentence. */
export const UNSEEN_DEBT = "the position has a debt its events do not show";
export const NO_TOTAL = "the event's Figures state no total";

/** Why the day's close stands, under the date of the chart it stands on. A chart that
 *  values one of the assets on some day has a price for it, only none at the
 *  event. */
export function noneWords(
  read: Extract<AfterRead, { status: "none" }>,
  { heldAt, liveHeld }: Pick<FlowModel, "heldAt" | "liveHeld">,
): string {
  if ("why" in read) return read.why;
  const drawn = [...heldAt, liveHeld].flat().filter((h) => read.unpriced.includes(h.symbol));
  const never = drawn.length > 0 && drawn.every((h) => h.unpriced || !(h.usd > 0));
  return `there is no price for ${listWords(read.unpriced)}${never ? "" : " at this event"}`;
}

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
      return unpriced.length > 0 ? { status: "none", unpriced } : { status: "none", why: NO_TOTAL };
    }
    const without = total.partial?.words;
    stated.push({ usd, prov: total.info, ...(without ? { without } : {}), assets });
  }
  const [collateral, debt] = stated;
  return { status: "ready", sides: { collateral, ...(debt ? { debt } : {}) } };
}
