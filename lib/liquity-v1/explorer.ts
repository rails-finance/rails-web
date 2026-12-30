// The words for one Liquity V1 event: its title, and the name and description
// its address gives the page. An event's address opens the position with that
// event chosen (lib/shared/event-landing.ts).

import { formatDateLong } from "@/lib/date";
import { isLiquityV1Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { eventTitleWords, makeEventTitle, type EventTitle, type EventTitleAmount } from "@/lib/shared/event-title";
import { COLL_VERB, DEBT_VERB } from "@/lib/shared/liquity-fork-ops";
import { liquityV1EventProse } from "@/lib/liquity-v1/event-prose";
import {
  COLLATERAL_ADDRESS,
  COLLATERAL_SYMBOL,
  DEBT_SYMBOL,
  LIQUITY_V1_ADDRESSES,
} from "@/lib/liquity-v1/asset-catalog";
import {
  LIQUIDATION_DEBT_VERB,
  LIQUIDATION_SURPLUS_WORD,
  LIQUITY_V1_RESERVE,
  liquidationSplit,
  redemptionSplit,
} from "@/lib/liquity-v1/event-figures";

const WORDS = {
  timeline_link: "See the whole history in the timeline.",

  description: (account: string, day: string) => `One transaction from the Liquity V1 Trove of ${account}, on ${day}.`,
};

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The event's title: T1's word and the amounts its head states (an open's and
 *  adjust's verbs on each axis, a redemption's cleared LUSD and reduced ETH, a
 *  liquidation's seized and cleared, a close's repaid debt). Also read on the
 *  server. `surplusRaw`, the card's CollSurplusPool read, divides a
 *  liquidation's ETH and sets a full
 *  redemption's ETH taken as the card's head states it; without it the figure
 *  is the LUSD redeemed over the price at the block. */
export function liquityV1EventTitle(event: BaseActivityEvent, surplusRaw?: string | null): EventTitle {
  if (!isLiquityV1Event(event)) return makeEventTitle(event, event.actionLabel, []);
  const ctx = event.context.data;
  const isRedemption = ctx.eventType === "redemption";
  const isOpen = ctx.eventType === "openTrove";
  const isAdjust = ctx.eventType === "adjustTrove";
  const isLiq = ctx.eventType === "liquidation";
  const isClose = ctx.eventType === "closeTrove";
  const perAxis = isOpen || isAdjust;
  const coll = Number(ctx.collDelta) || 0;
  const debt = Number(ctx.debtDelta) || 0;
  const split = redemptionSplit(ctx, surplusRaw);
  const liq = liquidationSplit(ctx, surplusRaw);

  const collAmount: EventTitleAmount | null =
    coll === 0
      ? null
      : split?.full
        ? { value: split.ethToRedeemer, symbol: COLLATERAL_SYMBOL, address: COLLATERAL_ADDRESS, label: "Reduced" }
        : {
            value: liq ? -liq.taken : coll,
            symbol: COLLATERAL_SYMBOL,
            address: COLLATERAL_ADDRESS,
            label: isRedemption
              ? "Reduced"
              : liq
                ? liq.label
                : perAxis
                  ? coll > 0
                    ? COLL_VERB.add
                    : COLL_VERB.withdraw
                  : undefined,
          };
  const surplusAmount: EventTitleAmount | null =
    liq?.state === "split"
      ? {
          value: -liq.surplus,
          symbol: COLLATERAL_SYMBOL,
          address: COLLATERAL_ADDRESS,
          label: LIQUIDATION_SURPLUS_WORD,
        }
      : null;
  let debtAmount: EventTitleAmount | null = null;
  if (debt !== 0 && isClose)
    debtAmount = {
      value: Math.max(0, Math.abs(debt) - LIQUITY_V1_RESERVE),
      symbol: DEBT_SYMBOL,
      address: LIQUITY_V1_ADDRESSES.LUSD,
    };
  else if (debt > 0 && perAxis && ctx.lusdReceived != null && ctx.borrowingFee != null)
    debtAmount = {
      value: Number(ctx.lusdReceived),
      symbol: DEBT_SYMBOL,
      address: LIQUITY_V1_ADDRESSES.LUSD,
      label: DEBT_VERB.borrow,
    };
  else if (debt !== 0)
    debtAmount = {
      value: debt,
      symbol: DEBT_SYMBOL,
      address: LIQUITY_V1_ADDRESSES.LUSD,
      label: isRedemption
        ? "Cleared"
        : isLiq
          ? LIQUIDATION_DEBT_VERB
          : perAxis
            ? debt > 0
              ? DEBT_VERB.borrow
              : DEBT_VERB.repay
            : undefined,
    };
  const title = makeEventTitle(
    event,
    isOpen ? "Open" : event.actionLabel,
    isRedemption ? [debtAmount, collAmount] : [collAmount, surplusAmount, debtAmount],
  );
  return isAdjust && title.amounts.length > 0 ? { ...title, kind: "" } : title;
}

/** The event's heading in words, for the browser title. It follows the
 *  page's h1 (rails-ops decision 0045, "Ruled since"): the Explanation's first
 *  sentence, else the title in words. Also read on the server. */
export function liquityV1EventHeading(event: BaseActivityEvent): string {
  if (isLiquityV1Event(event)) {
    const ctx = event.context.data;
    const lead = liquityV1EventProse({ ctx, price: ctx.priceAtBlock?.usd ?? null }).L4[0]?.text;
    if (lead) return lead;
  }
  return eventTitleWords(liquityV1EventTitle(event));
}

/** The page's metadata description, also read on the server. */
export function liquityV1EventPageDescription(wallet: string, timestamp: number): string {
  return `${WORDS.description(short(wallet), formatDateLong(timestamp))} ${WORDS.timeline_link}`;
}
