// The words for one SparkLend event: its title, and the name and description
// its address gives the page. An event's address opens the position with that
// event chosen (lib/shared/event-landing.ts). The words are the strings file's
// `page_words` (content/spark/event-prose.yaml).

import { formatDateLong } from "@/lib/date";
import { isSparkEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { eventTitleWords, makeEventTitle, type EventTitle } from "@/lib/shared/event-title";
import { sparkRowLabel } from "@/lib/spark/event-label";
import { isSparkLiquidationFee, type SparkTimelineEvent } from "@/lib/spark/liquidation-fee";
import { PROSE, SPARK_PAGE_WORDS } from "@/lib/spark/event-templates";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The event's title: T1's word and the amounts its head states (a
 *  liquidation's collateral and debt, else the reserve moved). Also read on the
 *  server. */
export function sparkEventTitle(event: BaseActivityEvent, siblings?: readonly SparkTimelineEvent[]): EventTitle {
  if (!isSparkEvent(event)) return makeEventTitle(event, event.actionLabel, []);
  const ctx = event.context.data;
  const kind = sparkRowLabel(ctx, event.actionLabel, isSparkLiquidationFee(ctx, siblings));
  if (ctx.eventType === "liquidation")
    return makeEventTitle(event, kind, [
      { value: Number(ctx.assetsDelta) || 0, symbol: ctx.collateralSymbol ?? "", label: "Collateral" },
      { value: Number(ctx.debtDelta ?? "0") || 0, symbol: ctx.reserveSymbol, label: "Debt" },
    ]);
  return makeEventTitle(event, kind, [{ value: Number(ctx.assetsDelta) || 0, symbol: ctx.reserveSymbol }]);
}

/** The event's heading: the title in words. Also read on the server. */
export function sparkEventHeading(event: BaseActivityEvent, siblings?: readonly SparkTimelineEvent[]): string {
  return eventTitleWords(sparkEventTitle(event, siblings));
}

/** The page's metadata description, also read on the server. */
export function sparkEventPageDescription(wallet: string, timestamp: number): string {
  const text = PROSE.fillText(SPARK_PAGE_WORDS.description, {
    account: short(wallet),
    day: formatDateLong(timestamp),
  });
  return `${text} ${SPARK_PAGE_WORDS.timeline_link}`;
}
