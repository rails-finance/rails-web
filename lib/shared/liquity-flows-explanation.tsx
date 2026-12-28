// The Lifetime flows panel's Explanation lines for a Liquity-family Trove
// (lib/shared/liquity-flows.ts): what each side's lines are, what the two
// remainders hold, the prices, and how a closed life and a zombie read.

import type { ReactNode } from "react";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { carriedBullet, FlowsBullets, stillOpen } from "@/components/shared/flows-text";
import { LIQUITY_V1_RECEIPT_READS } from "@/lib/liquity-v1/receipt-reads";
import { flowSums, heldNow, type FlowPhrases } from "@/lib/shared/flow-sums";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { LQ } from "@/lib/shared/liquity-flows";
import { notAskedWords } from "@/lib/shared/not-asked";

export interface LiquityFlowsNoteProps {
  collSymbol: string;
  debtSymbol: string;
  /** Events whose row carries no price of their own. */
  unpriced: number;
  /** The Trove closed and was opened again at least once. */
  lives: number;
  zombie: boolean;
  /** The collateral between events is at the branch's daily price. */
  daily?: boolean;
  /** The branch shut down (ui-jobs 612): interest stopped then, and the Trove
   *  takes no new debt. */
  shutDown?: boolean;
}

export function LiquityFlowsNote({
  collSymbol,
  debtSymbol,
  unpriced,
  lives,
  zombie,
  daily = false,
  shutDown = false,
}: LiquityFlowsNoteProps): ReactNode {
  return (
    <div className="space-y-2" data-liquity-flows-note="" data-anatomy="F14">
      <p>
        The collateral side adds up to what the Trove holds: {collSymbol} deposited, plus redistribution gains from
        liquidated Troves, less what was withdrawn, taken by redemptions and liquidated (and, after a liquidation, the
        surplus left to claim). Each flow is valued at the branch&apos;s price when it happened, so the last line,
        Market move, is the change in {collSymbol}&apos;s price since each flow.
      </p>
      <p>
        The debt side adds up to what the Trove owes, in {debtSymbol} at its $1 face: borrowed, plus the interest, the
        upfront fees, the batch management fees and the debt redistributed from liquidated Troves, less what was repaid,
        redeemed and liquidated. Each event records the debt after it, so the interest to that event is exact; on a
        batch member it is split into interest and the batch&apos;s fee by their two rates.{" "}
        {shutDown
          ? "Interest since the last event is the last line: the interest the Trove's rate built on its recorded debt until its branch shut down, when interest stopped."
          : "Interest since the last event is the last line: the interest the Trove's rate has built on its recorded debt since then (at today's stop, the Trove's own current figure, with any redistribution and batch fee not yet recorded on their own lines)."}
      </p>
      <p>
        {daily
          ? "Between the Trove's events its collateral is valued at the branch's price at each day's close: the last price any Trove's operation on the branch recorded that day. A day no Trove touched keeps the day before's."
          : "No daily price is recorded for the branch yet, so between the Trove's events its collateral keeps the price of its latest event, and a price more than 30 days old is stated as such."}
        {unpriced === 1 && " One of its events carries no price; its flows take the nearest price before it."}
        {unpriced > 1 &&
          ` ${unpriced.toLocaleString("en-US")} of its events carry no price; their flows take the nearest price before them.`}
      </p>
      <p>
        The bars and the sums cover every life of this Trove: a closed life&apos;s flows stay in the bars and the line
        reads zero while the Trove is closed
        {lives > 1 ? ` (it has had ${lives} lives)` : ""}. A dormant Trove, redeemed below the minimum debt, still holds
        its collateral and owes its debt, so both stay solid on the bars
        {shutDown ? "" : " until its owner closes it or brings it back above the minimum"}
        {zombie ? "; this Trove is dormant now" : ""}.
      </p>
    </div>
  );
}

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
  /** ETH's daily closing price was read. */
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
      {!read && stillOpen(timeline) && (
        <ExplainBullet data-today-estimated="">
          What the Trove holds and owes now was not read, so these amounts are not compared with it.
        </ExplainBullet>
      )}
      {life && life.of > 1 && (
        <ExplainBullet>
          These amounts cover life {life.n} of {life.of} of this wallet&apos;s Trove; each has its own page.
        </ExplainBullet>
      )}
      {surplusOnBlockPrice && (
        <ExplainBullet>
          What the closing redemption left over was not read, so it is worked out from ETH&apos;s price at that block.
        </ExplainBullet>
      )}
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
      {!daily && carriedBullet("ETH's daily prices are not in hand", "Trove", false)}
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
