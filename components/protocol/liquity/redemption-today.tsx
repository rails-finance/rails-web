"use client";

// The line under a redemption's price row: the redeemed collateral at the
// latest block's price against the debt it paid off, each figure with its
// receipt.

import { Prov } from "@/components/shared/provenance";
import { useTodayPriceInfo } from "@/components/shared/price-basis";
import { fillText, type LiquityL2 } from "@/lib/liquity/event-prose";
import { redemptionTodayProv, type EventCoords } from "@/lib/liquity/event-provenance";
import { L2_WORDS } from "@/lib/liquity/event-templates";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatExact } from "@/lib/utils/format";

type Today = NonNullable<NonNullable<LiquityL2["redemption"]>["todayFigures"]>;

export function RedemptionToday({
  today,
  coll,
  debt,
  coords,
}: {
  today: Today;
  coll: string;
  debt: string;
  coords: EventCoords;
}) {
  const priceInfo = useTodayPriceInfo(coll);
  const vs = redemptionTodayProv(today, coll, debt, coords);
  return fillNodes(
    today.side === "lower" ? L2_WORDS.redemption_today_lower : L2_WORDS.redemption_today_higher,
    {
      price_today: (
        <Prov info={priceInfo} value={formatExact(today.price)}>
          {fillText("{price_today}", { price_today: today.price })}
        </Prov>
      ),
      coll_symbol: coll,
      redemption_vs_today_usd: (
        <Prov info={vs.info} value={vs.value}>
          {fillText("{redemption_vs_today_usd}", { redemption_vs_today_usd: today.usd })}
        </Prov>
      ),
    },
    `L2_words.redemption_today_${today.side}`,
  );
}
