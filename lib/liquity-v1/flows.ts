// Lifetime flows for a Liquity V1 Trove life: the page's rows mapped onto the
// Liquity family's replay (lib/shared/liquity-flows.ts; rails-ops
// reference/lifetime-flows-scrubber.md, "Liquity V1").
// ----------------------------------------------------------------------------
// Each row states the Trove's collateral and debt after it (TroveUpdated). V1
// charges no interest, so the debt moves only by:
//
//     debt after − debt before = act + borrowing fee + redistributed debt ± reserve
//
//   • the borrowing fee: the transaction receipt's LUSDBorrowingFeePaid for the
//     owner (the receipt read, /api/chain/liquity-v1/event); unread, it stays
//     in Borrowed and is counted;
//   • the reserve: the 200 LUSD liquidation reserve every open adds to the
//     debt, burned when the owner closes the Trove or a redemption cancels the
//     last of its debt ("Reserve burned"); a liquidation pays it to the
//     liquidator, so there it is part of the debt liquidated;
//   • redistribution: eventless. A liquidation the Stability Pool cannot cover
//     raises the system's L_ETH and L_LUSDDebt, and each Trove takes its share
//     at its next touch. The TroveManager then emits a TroveUpdated with the
//     operation applyPendingRewards (the index's `accrue` row) stating the
//     balances with the gains applied, ahead of the touch's own row. The step
//     from the last recorded balances to that row's is the redistribution, put
//     on the touch's "Redistribution gains" / "Redistributed debt". A pending
//     share a liquidation or a full redemption takes with it is not on the
//     rows (TroveLiquidated states the whole; the rows state the recorded
//     part). L_ETH and L_LUSDDebt only ever rise, and both read zero at block
//     26,098,636 (1 Oct 2026): no V1 liquidation had been redistributed by
//     then, so no Trove had a share waiting and no `accrue` row was due.
//
// Prices: ETH at Liquity's PriceFeed price at the event's block — on the
// redemption and liquidation rows (server mig 110), else the receipt read's
// lastGoodPrice; unread, the day's closing price where Liquity V2's WETH
// branch recorded one, else the nearest recorded event's.
//
// Pure: tested offline in scripts/verify/verify-liquity-flows.ts.

import { LIQUITY_V1_RECEIPT_READS } from "@/lib/liquity-v1/receipt-reads";
import type { BaseActivityEvent, LiquityV1Context } from "@/lib/shared/types/event-shape";
import { isLiquityV1Event } from "@/lib/shared/types/event-shape";
import type { LiquityFlowEvent } from "@/lib/shared/liquity-flows";
import type { LiquityV1EventRead } from "@/lib/sources/chain/liquity-v1-event";
import { LIQUITY_V1_RESERVE, liquidationSplit, redemptionSplit } from "@/lib/liquity-v1/event-figures";
import { digitsSum, negated } from "@/lib/shared/figure-receipt";
import { formatUnitsExact, toPlainDecimal } from "@/lib/utils/format";
import type { DayObs } from "@/lib/shared/price-series";

const DAY_S = 86_400;
const EPS = 1e-9;

/** `a` less `b`, in every digit. */
const less = (a: string | undefined, b: string | undefined) => digitsSum([a, negated(b)])?.digits;

/** What a receipt read adds to an owner's event. */
export interface LiquityV1FlowRead {
  /** PriceFeed.lastGoodPrice at the block. */
  priceUsd: number | null;
  /** LUSDBorrowingFeePaid for the owner; null where the transaction drew none. */
  borrowingFee: string | null;
  /** The transaction's gas in ETH. */
  gas?: { gasCostEth: number } | null;
}

export interface LiquityV1FlowInput {
  /** The life's rows, as the page holds them. */
  events: BaseActivityEvent[];
  /** Receipt reads by transaction hash (lower case). */
  reads: Map<string, LiquityV1FlowRead> | null;
  /** The transactions whose receipts the page asked for, where it asked. */
  asked?: ReadonlySet<string> | null;
  /** ETH's closing price per UTC day, `[day, usd, block?]` ascending (Liquity
   *  V2's WETH branch), where the page read it. */
  daily: DayObs[] | null;
  /** The ETH the life's closing transaction left in the CollSurplusPool; `raw`, the credit in wei, sets a full
   *  redemption's surplus through the split the card draws (`redemptionSplit`). */
  surplus: { tx: string; eth: number; raw?: string | null } | null;
  /** The two reads that divide a closing liquidation's ETH (`liquidationSplit`): the CollSurplusPool's credit in
   *  wei, "0" where it found none, and the receipt; each null where it was not read. */
  closing?: { tx: string; credit: string | null; read: LiquityV1EventRead | null } | null;
}

export interface LiquityV1FlowEvents {
  events: LiquityFlowEvent[];
  /** How the events' ETH prices were found. */
  prices: { block: number; dayClose: number; nearest: number };
  /** Draws whose receipt was not read: their fee stays in Borrowed. */
  feesUnread: number;
  /** The owner's transactions the page did not ask for: past
   *  LIQUITY_V1_RECEIPT_READS. The draws, the events priced without them, and
   *  those with no gas. */
  notAsked: { fees: number; prices: number; gas: number };
  /** Rows that applied redistribution gains. */
  redistributions: number;
  /** The gas the owner's own transactions paid, in ETH, from the index or the
   *  receipt read; `unread` counts transactions with neither. */
  gas: { eth: number; txs: number; unread: number };
  /** A full redemption's surplus is the collateral less the LUSD redeemed over the PriceFeed price at its block:
   *  the page holds no CollSurplusPool read for it. */
  surplusOnBlockPrice: boolean;
  /** The closing liquidation's surplus was not read, so all its ETH is counted as liquidated. */
  surplusUnread: boolean;
}

const num = (s: string | undefined | null): number => {
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};

/** The owner transactions whose receipts the flows read: every open, adjust
 *  and close. Those whose row brought its read all count; at most `cap` of the
 *  others are asked for, draws first (their fee). */
export function liquityV1FlowTxs(events: BaseActivityEvent[], cap = LIQUITY_V1_RECEIPT_READS): string[] {
  const held: string[] = [];
  const draws: string[] = [];
  const rest: string[] = [];
  const seen = new Set<string>();
  for (const e of events) {
    if (!isLiquityV1Event(e) || !e.txHash) continue;
    const c = e.context.data;
    if (c.eventType !== "openTrove" && c.eventType !== "adjustTrove" && c.eventType !== "closeTrove") continue;
    if (c.priceAtBlock?.usd) continue;
    const tx = e.txHash.toLowerCase();
    if (seen.has(tx)) continue;
    seen.add(tx);
    (c.eventRead ? held : num(c.debtDelta) > EPS ? draws : rest).push(tx);
  }
  return [...held, ...[...draws, ...rest].slice(0, cap)];
}

export function liquityV1FlowEvents(input: LiquityV1FlowInput): LiquityV1FlowEvents {
  const daily = new Map((input.daily ?? []).map(([d, usd]) => [d, usd]));
  const dailyBlock = new Map((input.daily ?? []).map(([d, , block]) => [d, block ?? null]));
  const prices = { block: 0, dayClose: 0, nearest: 0 };
  let feesUnread = 0;
  const notAsked = { fees: 0, prices: 0, gas: 0 };
  let redistributions = 0;
  let surplusOnBlockPrice = false;
  let surplusUnread = false;
  const gas = { eth: 0, txs: 0, unread: 0 };
  const gasSeen = new Set<string>();
  const out: LiquityFlowEvent[] = [];
  // The balances the last mapped event left, and the redistribution an
  // applyPendingRewards row has applied since.
  let coll = 0;
  let debt = 0;
  let gain = { coll: 0, debt: 0 };
  // The same in every digit.
  let collExact: string | undefined = "0";
  let debtExact: string | undefined = "0";
  let gainExact: { coll?: string; debt?: string } = { coll: "0", debt: "0" };
  const feeTaken = new Set<string>();
  for (const e of input.events) {
    if (!isLiquityV1Event(e)) continue;
    const c: LiquityV1Context = e.context.data;
    const collAfter = num(c.collAfter);
    const debtAfter = num(c.debtAfter);
    // The index's `accrue` row: the TroveManager's applyPendingRewards.
    if ((c.eventType as string) === "accrue") {
      gain = { coll: collAfter - coll, debt: debtAfter - debt };
      gainExact = { coll: less(c.collAfter, collExact), debt: less(c.debtAfter, debtExact) };
      continue;
    }
    const tx = (e.txHash ?? "").toLowerCase();
    const read = input.reads?.get(tx) ?? null;
    const kind: LiquityFlowEvent["kind"] =
      c.eventType === "redemption" ? "redemption" : c.eventType === "liquidation" ? "liquidation" : "owner";
    const unasked =
      kind === "owner" && read == null && !c.priceAtBlock?.usd && input.asked != null && !input.asked.has(tx);
    if (kind === "owner" && tx && !gasSeen.has(tx)) {
      gasSeen.add(tx);
      gas.txs++;
      const paid = e.gas?.gasCostEth ?? read?.gas?.gasCostEth ?? null;
      if (paid != null && paid > 0) gas.eth += paid;
      else {
        gas.unread++;
        if (unasked) notAsked.gas++;
      }
    }
    const own = c.priceAtBlock?.usd ?? read?.priceUsd ?? null;
    const dayClose = daily.get(Math.floor(e.timestamp / DAY_S)) ?? null;
    const price = own != null && own > 0 ? own : dayClose;
    if (own != null && own > 0) prices.block++;
    else if (dayClose != null) prices.dayClose++;
    else prices.nearest++;
    if (unasked && !(own != null && own > 0)) notAsked.prices++;

    const redistColl = Math.max(0, gain.coll);
    const redistDebt = Math.max(0, gain.debt);
    if (redistColl > EPS || redistDebt > EPS) redistributions++;
    // The debt's move past the redistribution: the act, the fee, the reserve.
    const moved = debtAfter - debt - redistDebt;
    const closes = debtAfter <= EPS && collAfter <= EPS;
    let reserve = 0;
    if (c.eventType === "openTrove") reserve = LIQUITY_V1_RESERVE;
    else if (closes && (c.eventType === "closeTrove" || c.eventType === "redemption"))
      reserve = -Math.min(LIQUITY_V1_RESERVE, debt + redistDebt);
    let fee = 0;
    let feeExact: string | undefined = "0";
    if (kind === "owner" && moved - reserve > EPS) {
      if (read == null) {
        feesUnread++;
        if (unasked) notAsked.fees++;
      } else if (read.borrowingFee != null && !feeTaken.has(tx)) {
        fee = Math.min(Math.max(0, num(read.borrowingFee)), moved - reserve);
        feeExact = read.borrowingFee;
        feeTaken.add(tx);
      }
    }
    let surplus = 0;
    let surplusExact: string | undefined = "0";
    const unreadBefore = surplusUnread;
    if (closes && (kind === "liquidation" || kind === "redemption")) {
      const credit = input.surplus && input.surplus.tx.toLowerCase() === tx ? input.surplus : null;
      if (kind === "redemption") {
        const split = credit?.raw ? redemptionSplit(c, credit.raw) : credit ? null : redemptionSplit(c);
        if (split?.ethFrom === "price") surplusOnBlockPrice = true;
        surplus = split?.ethSurplus ?? credit?.eth ?? 0;
        surplusExact = split?.ethSurplusExact ?? undefined;
      } else if (credit && !credit.raw) {
        surplus = credit.eth;
        surplusExact = undefined;
      } else {
        const closing = input.closing?.tx.toLowerCase() === tx ? input.closing : null;
        const split = liquidationSplit(c, closing?.credit ?? credit?.raw, closing?.read ?? c.eventRead);
        if (split?.state === "unread") {
          surplusUnread = true;
          surplusExact = undefined;
        } else if (split) {
          surplus = split.surplus;
          surplusExact = split.surplusExact;
        }
      }
    }
    out.push({
      id: e.id,
      ts: e.timestamp,
      block: e.blockNumber,
      tx: e.txHash,
      kind,
      collAfter,
      debtAfter,
      collBefore: coll,
      debtBefore: debt,
      collOp: null,
      debtOp: moved - fee - reserve,
      upfrontFee: fee,
      collFromRedist: redistColl,
      debtFromRedist: redistDebt,
      surplus,
      ...(surplusUnread && !unreadBefore ? { surplusUnread: true as const } : {}),
      exact: {
        collAfter: c.collAfter,
        debtOp: digitsSum([
          c.debtAfter,
          negated(debtExact),
          redistDebt > 0 ? negated(gainExact.debt) : "0",
          negated(feeExact),
          negated(toPlainDecimal(reserve)),
        ])?.digits,
        collFromRedist: redistColl > 0 ? gainExact.coll : "0",
        upfrontFee: feeExact,
        surplus: surplusExact,
      },
      price: price != null && price > 0 ? price : null,
      // A day V1 has no read for takes Liquity V2's WETH close: the
      // day-close basis, its block and the event's named (ui-jobs 743).
      ...(!(own != null && own > 0) && dayClose != null
        ? {
            priceFrom: {
              source: "v2-weth-day" as const,
              day: Math.floor(e.timestamp / DAY_S),
              block: dailyBlock.get(Math.floor(e.timestamp / DAY_S)) ?? null,
            },
          }
        : {}),
      rate: 0,
      fee: 0,
      ...(reserve !== 0 ? { reserve } : {}),
    });
    coll = collAfter;
    debt = debtAfter;
    gain = { coll: 0, debt: 0 };
    collExact = c.collAfter;
    debtExact = c.debtAfter;
    gainExact = { coll: "0", debt: "0" };
  }
  return { events: out, prices, feesUnread, notAsked, redistributions, gas, surplusOnBlockPrice, surplusUnread };
}
