// The Lifetime flows panel's text for a Liquity V2 redeemer
// (lib/liquity-v2/redeemer-flows.ts): the days it redeemed on and those the
// price store has not read yet. The line's source is in the "?".

import type { ReactNode } from "react";
import { ExplainBullet } from "@/components/shared/explain-groups";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";

const DAY_S = 86_400;
/** "18 Nov '26", as the chart writes a day. */
const dayStamp = (tsSec: number) => `${shortDate(tsSec)} ${shortDateYear(tsSec)}`;

export function RedeemerFlowsNote({
  days,
  firstDay,
  lastDay,
  unreadThrough,
  priceFailed,
}: {
  /** Days with a redemption from this address. */
  days: number;
  firstDay: number;
  lastDay: number;
  /** The last day of the span the price store has not read yet, or null. */
  unreadThrough: number | null;
  /** The price read failed: no line, and the note says so. */
  priceFailed: boolean;
}): ReactNode {
  const first = dayStamp(firstDay * DAY_S);
  const last = dayStamp(lastDay * DAY_S);
  const noneRead = unreadThrough != null && unreadThrough >= lastDay;
  return (
    <ul className="space-y-2" data-liquity-v2-redeemer-flows-note="" data-anatomy="F14">
      <ExplainBullet>
        {days === 1
          ? `This address redeemed on one day, ${first}.`
          : `This address redeemed on ${days.toLocaleString("en-US")} days, from ${first} to ${last}.`}
      </ExplainBullet>
      {priceFailed && (
        <ExplainBullet data-redeemer-price-failed="">
          BOLD&apos;s price was not read, so the chart draws no line.
        </ExplainBullet>
      )}
      {noneRead && (
        <ExplainBullet data-redeemer-price-unread="all">
          BOLD&apos;s price is not read yet for these days, so the chart draws no line.
        </ExplainBullet>
      )}
      {unreadThrough != null && !noneRead && (
        <ExplainBullet data-redeemer-price-unread="">
          BOLD&apos;s price is not read yet up to {dayStamp(unreadThrough * DAY_S)}.
        </ExplainBullet>
      )}
    </ul>
  );
}

export const REDEEMER_FLOWS_CONTENT: LearnMoreContent = {
  title: "About this chart",
  intro: "The chart draws BOLD's market price over the days this address redeemed, with a mark on each of those days.",
  detailsHeading: "Key concepts:",
  details: [
    {
      bold: "BOLD's price",
      text: "the last price of the Curve BOLD/USDC pool at the end of the newest Liquity V2 event block stored each day, with USDC counted at $1.",
    },
    {
      bold: "Redemption",
      text: "anyone can hand BOLD back to Liquity for $1 of collateral, less a fee. It pays when BOLD trades below $1.",
    },
  ],
};
