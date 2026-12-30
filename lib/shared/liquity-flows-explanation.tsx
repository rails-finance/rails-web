// The text of a Liquity-family Trove's lifetime flows (lib/shared/liquity-flows.ts):
// each side's lines and what closes them, and what the record lacks.

import type { ReactNode } from "react";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { carriedBullet, FlowsBullets, stillOpen } from "@/components/shared/flows-text";
import { LIQUITY_V1_RECEIPT_READS } from "@/lib/liquity-v1/receipt-reads";
import { flowSums, heldNow, type FlowPhrases, type FlowSums } from "@/lib/shared/flow-sums";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { formatNum } from "@/lib/shared/format-event";
import { LQ } from "@/lib/shared/liquity-flows";
import { notAskedWords } from "@/lib/shared/not-asked";

/** The sums with what the live read counts since the last event, as the chart's
 *  last stop has them. */
function sumsToday(timeline: FlowTimeline): FlowSums {
  const sums: Record<string, number | null> = { ...flowSums(timeline) };
  for (const { bucket, usd } of timeline.live.pending ?? [])
    if (sums[bucket] !== null) sums[bucket] = usd == null ? null : (sums[bucket] ?? 0) + usd;
  return sums;
}

export interface LiquityFlowsNoteProps {
  timeline: FlowTimeline | null;
  /** What the Trove holds and owes: "known" where it is closed or the live read
   *  answered with a price, "out" while that read is. */
  now: "known" | "out" | "unread";
  debtSymbol: string;
  /** The collateral a liquidation left over was claimed. */
  surplusClaimed: boolean;
  /** Events whose row carries no price of their own. */
  unpriced: number;
  /** The Trove's lives (it closed and opened again). */
  lives: number;
  /** The branch shut down (ui-jobs 612): interest stopped then. */
  shutDown: boolean;
  /** Set where the branch's daily prices were asked for and not read. */
  dailyFailed?: boolean;
  /** ETH the owner's own transactions paid, where the page adds it up. */
  gasEth?: number;
  /** A liquidation's surplus was not read (lib/shared/trove-liquidation.ts). */
  surplusUnread?: boolean;
}

/** A Liquity V2 or fork Trove's lines. */
export const liquityV2Phrases = (debtSymbol: string, surplusClaimed: boolean, shutDown = false): FlowPhrases => ({
  collIn: [
    [LQ.deposited, "deposited {}"],
    [LQ.redistColl, "took in {} from liquidated Troves"],
  ],
  collOut: [
    [LQ.withdrawn, "{} withdrawn"],
    [LQ.collRedeemed, "{} taken by redemptions"],
    [LQ.collLiquidated, "{} liquidated"],
    [LQ.surplus, surplusClaimed ? "{} left over and claimed" : "{} left over to claim"],
  ],
  debtIn: [
    [LQ.borrowed, `borrowed {} of ${debtSymbol}`],
    [LQ.interest, "accrued {} of [interest]"],
    [LQ.upfront, "was charged {} in borrowing fees"],
    [LQ.batchFee, "was charged {} in batch management fees"],
    [LQ.redistDebt, "took on {} of debt from liquidated Troves"],
  ],
  debtOut: [
    [LQ.repaid, "{} repaid"],
    [LQ.debtRedeemed, "{} redeemed"],
    [LQ.debtLiquidated, "{} liquidated"],
  ],
  collIdle: true,
  debtGrows: shutDown ? "interest, up to the branch's shutdown," : "interest",
});

/** The text of a Liquity V2 or fork Trove's flows (lib/shared/liquity-flows.ts). */
export function LiquityFlowsNote({
  timeline,
  now,
  debtSymbol,
  surplusClaimed,
  unpriced,
  lives,
  shutDown,
  dailyFailed = false,
  gasEth = 0,
  surplusUnread,
}: LiquityFlowsNoteProps): ReactNode {
  if (!timeline) return null;
  return (
    <ul className="space-y-2" data-liquity-flows-note="" data-anatomy="F14">
      <FlowsBullets
        sums={now === "known" ? sumsToday(timeline) : flowSums(timeline)}
        phrases={liquityV2Phrases(debtSymbol, surplusClaimed, shutDown)}
        held={heldNow(timeline, now === "known")}
        lifetimeMarked
      />
      {leftOverLine(timeline)}
      {surplusUnread && surplusUnreadLine("collateral")}
      {now === "unread" && stillOpen(timeline) && NOT_COMPARED}
      {lives > 1 && <ExplainBullet>These amounts cover all {lives} lives of this Trove.</ExplainBullet>}
      {unpriced > 0 && (
        <ExplainBullet>
          {unpriced === 1
            ? "One event records no price, so it takes the price of the priced event nearest before it."
            : `${unpriced.toLocaleString("en-US")} events record no price, so they take the price of the priced event nearest before them.`}
        </ExplainBullet>
      )}
      {dailyFailed && carriedBullet("The branch's daily prices did not load", "Trove", false)}
      {gasEth > 0 && <ExplainBullet>The owner&apos;s transactions paid {fmtGasEth(gasEth)} ETH in gas.</ExplainBullet>}
    </ul>
  );
}

/** What was left over for the owner, in the collateral: the sum's dollars are the
 *  event's, and the notice over the timeline has the amount only while its read answers. */
function leftOverLine({ days }: Pick<FlowTimeline, "days">): ReactNode {
  const legs = days.flatMap((d) => (d.legs ?? []).filter((l) => l.bucket === LQ.surplus && (l.amount ?? 0) > 0));
  const amount = legs.reduce((n, l) => n + (l.amount ?? 0), 0);
  return amount > 0 ? (
    <ExplainBullet data-liquity-left-over="">
      The collateral left over for the owner was {formatNum(amount, 4)} {legs[0].symbol}.
    </ExplainBullet>
  ) : null;
}

const surplusUnreadLine = (what: string): ReactNode => (
  <ExplainBullet>
    {`How much of the liquidated ${what} was set aside for the owner was not read, so all of it is counted as liquidated.`}
  </ExplainBullet>
);

const NOT_COMPARED = (
  <ExplainBullet data-today-estimated="">
    What the Trove holds and owes now was not read, so these amounts are not compared with it.
  </ExplainBullet>
);

/** How many lives the replayed events hold: a new life opens on an event
 *  after one that left nothing. */
export function troveLives(events: { collAfter: number; debtAfter: number }[]): number {
  let lives = 0;
  let empty = true;
  for (const e of events) {
    const held = e.collAfter > 1e-12 || e.debtAfter > 1e-12;
    if (held && empty) lives += 1;
    empty = !held;
  }
  return lives;
}

export interface LiquityV1FlowsNoteProps {
  timeline: FlowTimeline | null;
  /** What the Trove holds and owes is known: it is closed, or the live read
   *  answered with ETH's price. */
  read: boolean;
  /** The ETH a close left over was claimed. */
  surplusClaimed: boolean;
  /** How the events' ETH prices were found (lib/liquity-v1/flows.ts). */
  prices: { block: number; dayClose: number; nearest: number };
  /** False only where the read of ETH's daily closing prices failed: true while it runs, and on a fixture. */
  daily: boolean;
  /** Draws whose fee was not read. */
  feesUnread: number;
  /** Of the draws, the prices and the gas not read, those of transactions the
   *  page did not ask for (lib/liquity-v1/flows.ts). */
  notAsked?: { fees: number; prices: number; gas: number };
  /** This life's number and the wallet's lives. */
  life: { n: number; of: number } | null;
  /** The gas the owner's own transactions paid (lib/liquity-v1/flows.ts). */
  gas?: { eth: number; txs: number; unread: number };
  /** The full redemption that closed the life has its surplus on the block price: no CollSurplusPool read
   *  (lib/liquity-v1/flows.ts). */
  surplusOnBlockPrice?: boolean;
  /** The closing liquidation's surplus was not read (lib/liquity-v1/flows.ts). */
  surplusUnread?: boolean;
}

/** A Liquity V1 Trove's lines. Its debt grows by nothing but a redistribution. */
export const liquityV1Phrases = (surplusClaimed: boolean): FlowPhrases => ({
  collIn: [
    [LQ.deposited, "deposited {}"],
    [LQ.redistColl, "took in {} from liquidated Troves"],
  ],
  collOut: [
    [LQ.withdrawn, "{} withdrawn"],
    [LQ.collRedeemed, "{} taken by redemptions"],
    [LQ.collLiquidated, "{} liquidated"],
    [LQ.surplus, surplusClaimed ? "{} left over and claimed" : "{} left over to claim"],
  ],
  debtIn: [
    [LQ.borrowed, "borrowed {} of LUSD"],
    [LQ.upfront, "was charged {} in borrowing fees"],
    [LQ.reserve, "set aside {} as its [liquidation reserve|liquidation-reserve]"],
    [LQ.redistDebt, "took on {} of debt from liquidated Troves"],
  ],
  debtOut: [
    [LQ.repaid, "{} repaid"],
    [LQ.reserveBurned, "{} of reserve cancelled"],
    [LQ.debtRedeemed, "{} redeemed"],
    [LQ.debtLiquidated, "{} liquidated"],
  ],
  collIdle: true,
  debtGrows: "debt from liquidated Troves",
});

const fmtGasEth = (eth: number): string => (eth < 0.001 ? eth.toFixed(6) : eth.toFixed(4));

const RECEIPTS_ASKED = `at most ${LIQUITY_V1_RECEIPT_READS} of the owner's transactions the server has not stored`;
/** The transactions a line has just counted that the page did not ask for. */
const notAskedOf = (
  k: number | undefined,
  of: number,
  nouns: readonly [string, string],
  what: string | null = "the transaction",
): string => (k ? ` ${notAskedWords(k, of, nouns, what, RECEIPTS_ASKED)}` : "");

/** The Explanation lines for a Liquity V1 Trove life (lib/liquity-v1/flows.ts). */
export function LiquityV1FlowsNote({
  timeline,
  read,
  surplusClaimed,
  prices,
  daily,
  feesUnread,
  notAsked,
  life,
  gas,
  surplusOnBlockPrice,
  surplusUnread,
}: LiquityV1FlowsNoteProps): ReactNode {
  if (!timeline) return null;
  const n = (k: number, one: string, many: string) => (k === 1 ? one : `${k.toLocaleString("en-US")} ${many}`);
  return (
    <ul className="space-y-2" data-liquity-flows-note="v1" data-anatomy="F14">
      <FlowsBullets
        sums={flowSums(timeline)}
        phrases={liquityV1Phrases(surplusClaimed)}
        held={heldNow(timeline, read)}
        lifetimeMarked
      />
      {leftOverLine(timeline)}
      {!read && stillOpen(timeline) && NOT_COMPARED}
      {life && life.of > 1 && (
        <ExplainBullet>
          These amounts cover life {life.n} of {life.of} of this wallet&apos;s Trove; each has a page.
        </ExplainBullet>
      )}
      {surplusOnBlockPrice && (
        <ExplainBullet>
          What the closing redemption left over was not read, so it is worked out from ETH&apos;s price at that block.
        </ExplainBullet>
      )}
      {surplusUnread && surplusUnreadLine("ETH")}
      {feesUnread > 0 && (
        <ExplainBullet>
          {`The fee of ${n(feesUnread, "one draw", "draws")} was not read, so it is counted as borrowed.${notAskedOf(notAsked?.fees, feesUnread, ["draw", "draws"])}`}
        </ExplainBullet>
      )}
      {prices.dayClose > 0 && (
        <ExplainBullet>
          {`${n(prices.dayClose, "One event has", "events have")} no ETH price read at ${prices.dayClose === 1 ? "its block, so it takes" : "their blocks, so they take"} that day's closing price.`}
        </ExplainBullet>
      )}
      {prices.nearest > 0 && (
        <ExplainBullet>
          {`${n(prices.nearest, "One event has", "events have")} no ETH price read for ${prices.nearest === 1 ? "its day, so it takes" : "their days, so they take"} the price of the Trove's nearest priced event before ${prices.nearest === 1 ? "it" : "them"}, or the first one after.`}
        </ExplainBullet>
      )}
      {!!notAsked?.prices && (
        <ExplainBullet>
          {notAskedOf(notAsked.prices, prices.dayClose + prices.nearest, ["event", "events"]).trim()}
        </ExplainBullet>
      )}
      {!daily && carriedBullet("ETH's daily prices did not load", "Trove", false)}
      {gas && gas.txs > 0 && (
        <ExplainBullet data-liquity-v1-flows-gas="">
          {gas.unread === 0
            ? `The owner's ${n(gas.txs, "transaction", "transactions")} paid ${fmtGasEth(gas.eth)} ETH in gas.`
            : `The gas of ${gas.unread === gas.txs ? "" : `${gas.unread.toLocaleString("en-US")} of `}the owner's ${n(gas.txs, "transaction", "transactions")} was not read, so no total is given here.${notAskedOf(notAsked?.gas, gas.unread, ["transaction", "transactions"], null)}`}
        </ExplainBullet>
      )}
    </ul>
  );
}
