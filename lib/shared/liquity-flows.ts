// Lifetime flows for a Liquity-family Trove (Liquity V2 and its forks Ebisu,
// Asymmetry and Basedollar): the Trove's own events replayed into the day rows
// the Lifetime flows panel reads (lib/shared/flows-timeline.ts; rails-ops
// reference/lifetime-flows-scrubber.md, "The Liquity family").
// ----------------------------------------------------------------------------
// Every Trove event states the collateral and the debt after it, and the
// TroveOperation log splits the move: the owner's act (or the amount a
// redemption or liquidation cleared), the upfront fee, and what a liquidated
// neighbour's redistribution added. On the debt side the rest of the move is
// the interest accrued since the Trove's last event:
//
//     debt after − debt before = act + upfront fee + redistributed debt + interest
//
// so the replay states interest exactly, event by event. On a batch member the
// interest also carries the batch's management fee, split by the batch's
// rate and fee in force before the event.
//
// Values. Collateral flows at the branch's price at their block, which every
// row carries (a row the filler has not priced takes the nearest recorded
// one). The debt is the stablecoin at its $1 face; between events it grows
// by the interest its rate builds on the recorded debt, which the day rows
// state as the debt's price (1 + rate × time since the last event), so every
// stop owes what the Trove owed that day. Between events the collateral takes
// the branch's daily price where the page read it (Liquity V2's
// /api/liquity-v2/prices/daily, `dailyColl`); a day the series lacks, and a
// fork, which has no daily lane, keeps the last price before it
// (`seriesCarry`).
//
// Pure: tested offline in scripts/verify/verify-liquity-flows.ts.

import type { FlowBucket, FlowDayRow, FlowEvent, FlowLeg, FlowTimeline } from "@/lib/shared/flows-timeline";
import { daysFromEvents, estimatedNow, flowLeg, livePriced } from "@/lib/shared/flows-timeline";
import type { ProvInput } from "@/components/shared/provenance";
import { amountText, shownUsd } from "@/lib/shared/shown-usd";
import type { FocusEvent } from "@/lib/shared/flow-focus";
import type { BaseActivityEvent, LiquityForkPriceAtBlock } from "@/lib/shared/types/event-shape";
import { isLiquityEvent } from "@/lib/shared/types/event-shape";
import { batchRateDebtMove } from "@/lib/liquity/batch-rate-move";
import { forkLiquidationSplit, liquityV2LiquidationSplit } from "@/lib/shared/trove-liquidation";
import type { DayObs, PriceLevel, PriceMarks } from "@/lib/shared/price-series";
import { levelByDay } from "@/lib/shared/price-series";
import { formatDate } from "@/lib/date";
import { NATIVE } from "@/lib/shared/asset-roster";
import { branchMcr } from "@/lib/liquity/event-safety";
import {
  getLiquidationThreshold,
  LIQUIDATION_PRICE_FORMULA,
  troveLiquidationPrice,
} from "@/lib/utils/liquidation-utils";
import { byChainPlace, compareWithinBlock, logOfId } from "@/lib/shared/event-order";
import { forkMcrAt, type ForkMcrStep } from "@/lib/shared/liquity-fork-ops";
import {
  fmtLtv,
  LTV_LIQUIDATION_PRICE_FORMULA,
  liquityFamilyTerms,
  ltvLiquidationPriceSummary,
} from "@/lib/liquity/ltv";

/** Liquity V2's year (Constants.sol `ONE_YEAR = 365 days`); its forks share it. */
const ONE_YEAR_S = 31_536_000;
const DAY_S = 86_400;
const DUST = 1e-9;

/** One Trove event, as every Liquity-family lane can state it. Amounts are
 *  human units; rates are annual percentages. */
export interface LiquityFlowExact {
  collAfter?: string;
  debtOp?: string;
  collFromRedist?: string;
  upfrontFee?: string;
  surplus?: string;
}

export interface LiquityFlowEvent {
  id: string;
  /** Unix seconds. */
  ts: number;
  block: number;
  tx?: string;
  kind: "owner" | "redemption" | "liquidation" | "other";
  collAfter: number;
  debtAfter: number;
  /** The balances the row states before it, which order two events in one
   *  block (their ids' log indexes can tie across transactions). */
  collBefore?: number;
  debtBefore?: number;
  /** The act's own moves (TroveOperation `_collChangeFromOperation`,
   *  `_debtChangeFromOperation`); null where the row carries no operation. */
  collOp: number | null;
  debtOp: number | null;
  upfrontFee: number;
  collFromRedist: number;
  debtFromRedist: number;
  /** Collateral left for the owner to claim after a liquidation (or, on
   *  Liquity V1, a redemption that closed the Trove). */
  surplus: number;
  /** A liquidation's surplus was not read (Liquity V1, whose row does not
   *  state it; a V2 or fork log that totals several Troves): `surplus` is 0 and the replay counts all that left the Trove
   *  as liquidated. */
  surplusUnread?: true;
  /** Liquity V1's 200 LUSD liquidation reserve: added to the debt at an
   *  open (+), burned at an owner's close or a full redemption (−). */
  reserve?: number;
  /** The branch's collateral price at the block, where recorded. */
  price: number | null;
  /** Where the price comes from, where it is not the family's feed at
   *  the event's block (ui-jobs 743): the _price a fork's TroveManager emits
   *  in its Redemption log, or (Liquity V1) Liquity V2's WETH branch close
   *  for a day V1 has no read for, with that close's day and block. */
  priceFrom?: { source: "redemption-log" } | { source: "v2-weth-day"; day: number; block: number | null };
  /** A redemption's redemption price (the PriceFeed's redemption leg), where recorded. */
  redemptionPrice?: number | null;
  /** The Trove's batch debt shares after the event, as an integer string:
   *  "0" outside a batch; absent where the row does not state them. Carried
   *  over rows that state no balances. */
  batchSharesAfter?: string;
  /** The rate and the batch's management fee in force after the event. */
  rate: number;
  fee: number;
  /** A rate change, and who set it: the owner (adjustTroveInterestRate) or
   *  the Trove's batch manager (setBatchManagerAnnualInterestRate). */
  rateBy?: "owner" | "delegate";
  /** The event's figures in every digit, as its row states them (the forks
   *  and Liquity V1). */
  exact?: LiquityFlowExact;
  /** The Trove joined a delegate's batch (a fork's setInterestBatchManager
   *  or openTroveAndJoinBatch), where the lane names it. */
  joinsBatch?: true;
}

/** Who set a rate change, by the operation's name. */
function rateByOf(op: string | undefined): LiquityFlowEvent["rateBy"] {
  return op === "adjustTroveInterestRate"
    ? "owner"
    : op === "setBatchManagerAnnualInterestRate"
      ? "delegate"
      : undefined;
}

/** Bucket keys. */
export const LQ = {
  deposited: "lq-deposited",
  redistColl: "lq-redist-coll",
  withdrawn: "lq-withdrawn",
  collRedeemed: "lq-coll-redeemed",
  collLiquidated: "lq-coll-liquidated",
  surplus: "lq-surplus",
  borrowed: "lq-borrowed",
  interest: "lq-interest",
  upfront: "lq-upfront",
  batchFee: "lq-batch-fee",
  redistDebt: "lq-redist-debt",
  repaid: "lq-repaid",
  debtRedeemed: "lq-debt-redeemed",
  debtLiquidated: "lq-debt-liquidated",
  reserve: "lq-reserve",
  reserveBurned: "lq-reserve-burned",
} as const;

/** Which Liquity the buckets and words are for: V2 and its forks, or V1 (no
 *  interest, a borrowing fee, the 200 LUSD liquidation reserve). */
export type LiquityFamily = "v2" | "v1";

/** The buckets in drawing order: inflows as they add up, outflows in the
 *  bar's order after what is held. Liquity V1 has no interest: its debt
 *  takes the borrowing fee and the liquidation reserve instead. */
export function liquityFlowBuckets(surplusClaimed: boolean, family: LiquityFamily = "v2"): FlowBucket[] {
  const all: FlowBucket[] = [
    { key: LQ.deposited, label: "Deposited", event: "Deposit", side: "collateral", dir: "in" },
    {
      key: LQ.redistColl,
      label: "Redistribution gains",
      event: "Redistribution",
      side: "collateral",
      dir: "in",
      hatch: "grid",
    },
    { key: LQ.withdrawn, label: "Withdrawn", event: "Withdraw", side: "collateral", dir: "out" },
    {
      key: LQ.collRedeemed,
      label: "Taken by redemptions",
      event: "Redemption",
      side: "collateral",
      dir: "out",
      tone: "redemption",
      hatch: "forward",
      link: "redemption",
    },
    {
      key: LQ.collLiquidated,
      label: "Liquidated",
      event: "Liquidation",
      side: "collateral",
      dir: "out",
      tone: "liquidation",
      hatch: "forward",
      link: "liquidation",
    },
    {
      key: LQ.surplus,
      label: surplusClaimed ? "Surplus claimed" : "Surplus to claim",
      event: "Liquidation",
      side: "collateral",
      dir: "out",
      hatch: "dots",
    },
    { key: LQ.borrowed, label: "Borrowed", event: "Borrow", side: "debt", dir: "in" },
    // Each inflow after Borrowed has its texture; interest is dashed
    // (standards/lexicon.md, lifetime bars' fills).
    { key: LQ.interest, label: "Interest", event: "", flow: "interest", side: "debt", dir: "in", hatch: "dashes" },
    {
      key: LQ.upfront,
      label: "Upfront Borrowing Fees",
      event: "Upfront Borrowing Fee",
      side: "debt",
      dir: "in",
      hatch: "checker",
    },
    {
      key: LQ.batchFee,
      label: "Batch management fees",
      event: "",
      flow: "interest",
      side: "debt",
      dir: "in",
      hatch: "dots",
    },
    {
      key: LQ.redistDebt,
      label: "Redistributed debt",
      event: "Redistribution",
      side: "debt",
      dir: "in",
      hatch: "grid",
    },
    {
      key: LQ.reserve,
      label: "Liquidation reserve",
      event: "Open",
      side: "debt",
      dir: "in",
      hatch: "horizontal",
      totalWith: "the liquidation reserve",
    },
    { key: LQ.repaid, label: "Repaid", event: "Repay", side: "debt", dir: "out" },
    {
      key: LQ.reserveBurned,
      label: "Reserve burned",
      event: "Close",
      side: "debt",
      dir: "out",
      hatch: "dashes",
    },
    {
      key: LQ.debtRedeemed,
      label: "Redeemed",
      event: "Redemption",
      side: "debt",
      dir: "out",
      tone: "redemption",
      hatch: "forward",
      link: "redemption",
    },
    {
      key: LQ.debtLiquidated,
      label: "Liquidated",
      event: "Liquidation",
      side: "debt",
      dir: "out",
      tone: "liquidation",
      hatch: "forward",
      link: "liquidation",
    },
  ];
  if (family === "v2") return all.filter((b) => b.key !== LQ.reserve && b.key !== LQ.reserveBurned);
  const v1Out = new Set<string>([LQ.interest, LQ.batchFee]);
  return all
    .filter((b) => !v1Out.has(b.key))
    .map((b) =>
      b.key === LQ.upfront
        ? { ...b, label: "Borrowing fees", event: "Borrowing fee" }
        : b.key === LQ.surplus
          ? { ...b, event: "Liquidation or redemption" }
          : b,
    );
}

/** What a live read of the Trove states now (getLatestTroveData), where the
 *  page has one: the whole collateral and debt, and the parts no event has
 *  recorded yet. */
export interface LiquityLive {
  /** The branch's price now. */
  price: number | null;
  /** The block the live read stands at, where it names one (ui-jobs 743). */
  block?: number | null;
  coll?: number;
  debt?: number;
  accruedInterest?: number;
  batchFee?: number;
  redistColl?: number;
  redistDebt?: number;
}

export interface LiquityFlowOptions {
  collSymbol: string;
  debtSymbol: string;
  live: LiquityLive | null;
  surplusClaimed: boolean;
  /** Unix seconds now; the page's clock. */
  now: number;
  /** The day rows keep these events alone, each as the whole replay reads it
   *  (the events row under the timeline's filters). */
  only?: ReadonlySet<string>;
  /** Liquity V1, or V2 and its forks (the default). */
  family?: LiquityFamily;
  /** The branch's daily price, `[UTC day, usd, block?]` ascending, where the page
   *  read one (Liquity V2's daily route); null or absent keeps each event's
   *  price between events. */
  dailyColl?: DayObs[] | null;
  /** The price view: each row's price marked on the collateral's line and
   *  the liquidation level beside it, for the branch named (Liquity V1: "ETH",
   *  its 110 % minimum). */
  priceView?: { collateralType: string; fork?: LiquityForkLevel };
  /** Unix seconds the Trove's branch shut down (ui-jobs 612): interest stops
   *  accruing then. */
  shutdownAt?: number | null;
  /** Its pools were emptied (`liquidatesAfterShutdown` false): the liquidation
   *  level ends at the shutdown. */
  levelEndsAtShutdown?: boolean;
  /** Whose price the collateral takes, in words, where the page names it
   *  (Liquity V2: `liquityV2PriceNote`); unset, "the branch PriceFeed's price". */
  priceNote?: string;
}

/** A fork branch's minimum for the price view's level (Ebisu, Asymmetry,
 *  Basedollar): today's, the earlier ones its catalog lists (`forkMcrAt`),
 *  and what the catalog's list rests on. */
export interface LiquityForkLevel {
  /** The fork's name, for the wording ("Ebisu"). */
  name: string;
  /** The branch manager whose logs set the minimum, for the change markers' receipts. */
  branchManager?: string;
  mcr: number;
  mcrBefore?: readonly ForkMcrStep[];
  /** The branch manager's logs were read for every move of the minimum (Ebisu),
   *  so a branch with no step has none; otherwise no history is listed and
   *  today's is held. */
  stepsRead: boolean;
  /** Where the rows price only some events (Basedollar: redemptions and
   *  liquidations), the words naming them. */
  pricedRows?: string;
}

/** A replayed event's legs, for the tests and the Explanation. */
export interface LiquityReplayed {
  ev: LiquityFlowEvent;
  price: number;
  /** The price was the nearest recorded one, not the event's own. */
  borrowedPrice: boolean;
  /** The block the price was recorded at (the event's, or the one it
   *  borrowed from), where known (ui-jobs 743). */
  priceBlock: number | null;
  /** A borrowed price's direction: the last priced event's, or (before the
   *  first) the next one's. */
  priceDirection?: "last" | "next";
  legs: { bucket: string; amount: number }[];
}

/** A Trove's leg with its parts (ui-jobs 743): collateral at the branch
 *  PriceFeed's price as shown, at its block, a borrowed price naming both
 *  blocks; debt at its $1 face. */
function liquityLeg(
  r: LiquityReplayed,
  l: { bucket: string; amount: number },
  collSymbol: string,
  debtSymbol: string,
  family: LiquityFamily,
  priceNote?: string,
): FlowLeg {
  if (!COLL_BUCKETS.has(l.bucket))
    return flowLeg({
      bucket: l.bucket,
      amount: l.amount,
      symbol: debtSymbol,
      price: 1,
      priceNote: `$1, ${debtSymbol}'s face: one ${debtSymbol} counts as one dollar`,
      face: true,
      ...(l.bucket === LQ.interest || l.bucket === LQ.batchFee ? { accrual: true } : {}),
    });
  const at = r.ev.block;
  const note = liquityPriceNote(r, family, priceNote);
  return flowLeg({
    bucket: l.bucket,
    amount: l.amount,
    symbol: collSymbol,
    price: r.price > 0 ? r.price : null,
    block: r.borrowedPrice
      ? r.priceBlock
      : !r.borrowedPrice && r.ev.priceFrom?.source === "v2-weth-day"
        ? r.ev.priceFrom.block
        : at,
    priceNote: note,
  });
}

/** A Trove row's price in words (ui-jobs 743): its source, its block, and
 *  for a price taken from another event or another feed, both blocks. */
export function liquityPriceNote(r: LiquityReplayed, family: LiquityFamily, priceNote?: string): string {
  const n = (b: number) => b.toLocaleString("en-US");
  const at = r.ev.block;
  const feedOf = (ev: LiquityFlowEvent) =>
    ev.priceFrom?.source === "redemption-log"
      ? "_price in the Redemption log"
      : family === "v1"
        ? "Liquity's PriceFeed lastGoodPrice"
        : (priceNote ?? "the branch PriceFeed's price");
  const from = r.ev.priceFrom;
  if (!r.borrowedPrice && from?.source === "v2-weth-day")
    return `Liquity V2's WETH PriceFeed, the close of ${dayWords(from.day)} ${from.block != null ? `at block ${n(from.block)}` : "at a block the daily store's route does not name"}; this event is at block ${n(at)}`;
  if (!r.borrowedPrice) return `${feedOf(r.ev)}, block ${n(at)}`;
  const dir = r.priceDirection === "next" ? "the next priced event's" : "the last priced event's";
  return r.priceBlock != null
    ? `${dir} price, at block ${n(r.priceBlock)}; this event is at block ${n(at)}`
    : `${dir} price, at a block this read does not name; this event is at block ${n(at)}`;
}

const dayWords = (day: number): string =>
  new Date(day * 86_400_000).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** Orders the events inside each block by their stated balances: each next
 *  one is the event whose before-state is the last one's after-state. Events
 *  that state none keep their order. */
function chainBlocks(sorted: LiquityFlowEvent[]): LiquityFlowEvent[] {
  const out: LiquityFlowEvent[] = [];
  let coll = 0;
  let debt = 0;
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j < sorted.length && sorted[j].block === sorted[i].block) j++;
    const left = sorted.slice(i, j);
    while (left.length > 0) {
      let k = left.findIndex(
        (e) => e.collBefore != null && e.debtBefore != null && near(e.collBefore, coll) && near(e.debtBefore, debt),
      );
      if (k < 0) k = 0;
      const [e] = left.splice(k, 1);
      out.push(e);
      coll = e.collAfter;
      debt = e.debtAfter;
    }
    i = j;
  }
  return out;
}

/** The per-event replay: each event's legs in token units, by bucket. */
export function replayLiquity(events: LiquityFlowEvent[]): LiquityReplayed[] {
  // The builders list a block's transactions in the chain's order.
  const sorted = chainBlocks(
    byChainPlace(events, (e) => ({ block: e.block, tx: e.tx ?? e.id.split(/[_-]/)[0], log: logOfId(e.id) })),
  );
  // A row the filler has not priced takes the last recorded price before it,
  // else the first after it.
  const firstPriced = sorted.find((e) => e.price != null && e.price > 0);
  const firstPrice = firstPriced?.price ?? 0;
  let lastPrice = firstPrice;
  let lastBlock: number | null = firstPriced?.block ?? null;
  let seenOwn = false;
  let collBefore = 0;
  let debtBefore = 0;
  let rate = 0;
  let fee = 0;
  const out: LiquityReplayed[] = [];
  for (const ev of sorted) {
    const own = ev.price != null && ev.price > 0;
    if (own) {
      lastPrice = ev.price as number;
      lastBlock = ev.block ?? null;
      seenOwn = true;
    }
    const legs: { bucket: string; amount: number }[] = [];
    const add = (bucket: string, amount: number) => {
      if (Math.abs(amount) > DUST) legs.push({ bucket, amount });
    };
    const dColl = ev.collAfter - collBefore;
    const dDebt = ev.debtAfter - debtBefore;
    const collRedist = Math.max(0, ev.collFromRedist);
    const debtRedist = Math.max(0, ev.debtFromRedist);
    const upfront = Math.max(0, ev.upfrontFee);
    const reserve = ev.reserve ?? 0;
    // The act's collateral move is the change less the redistribution, so the
    // side adds up to the recorded balance whatever the log rounds.
    const collOp = dColl - collRedist;
    add(LQ.redistColl, collRedist);
    add(LQ.redistDebt, debtRedist);
    add(LQ.upfront, upfront);
    if (reserve > 0) add(LQ.reserve, reserve);
    else add(LQ.reserveBurned, -reserve);
    let debtOp = ev.debtOp ?? 0;
    if (ev.kind === "liquidation" && ev.debtOp == null) debtOp = -(debtBefore + debtRedist + upfront);
    // Interest accrued since the last event: the rest of the debt's move.
    const accrued = dDebt - debtOp - upfront - debtRedist - reserve;
    const share = fee > 0 && rate + fee > 0 ? fee / (rate + fee) : 0;
    add(LQ.batchFee, accrued * share);
    add(LQ.interest, accrued * (1 - share));
    if (ev.kind === "liquidation") {
      const taken = Math.max(0, -collOp);
      const surplus = Math.min(taken, Math.max(0, ev.surplus));
      add(LQ.collLiquidated, taken - surplus);
      add(LQ.surplus, surplus);
      if (collOp > 0) add(LQ.deposited, collOp);
      add(LQ.debtLiquidated, Math.max(0, -debtOp));
      if (debtOp > 0) add(LQ.borrowed, debtOp);
    } else if (ev.kind === "redemption") {
      // A Liquity V1 redemption that cancels the last of the debt closes the
      // Trove and leaves the rest of its collateral to claim.
      const taken = Math.max(0, -collOp);
      const surplus = Math.min(taken, Math.max(0, ev.surplus));
      add(LQ.collRedeemed, taken - surplus);
      add(LQ.surplus, surplus);
      if (collOp > 0) add(LQ.deposited, collOp);
      add(LQ.debtRedeemed, Math.max(0, -debtOp));
      if (debtOp > 0) add(LQ.borrowed, debtOp);
    } else {
      if (collOp > 0) add(LQ.deposited, collOp);
      else add(LQ.withdrawn, -collOp);
      if (debtOp > 0) add(LQ.borrowed, debtOp);
      else add(LQ.repaid, -debtOp);
    }
    out.push({
      ev,
      price: own ? (ev.price as number) : lastPrice,
      borrowedPrice: !own,
      priceBlock: own ? (ev.block ?? null) : lastBlock,
      ...(own ? {} : { priceDirection: seenOwn ? ("last" as const) : ("next" as const) }),
      legs,
    });
    collBefore = ev.collAfter;
    debtBefore = ev.debtAfter;
    rate = ev.rate;
    fee = ev.fee;
  }
  return out;
}

const COLL_BUCKETS = new Set<string>([
  LQ.deposited,
  LQ.redistColl,
  LQ.withdrawn,
  LQ.collRedeemed,
  LQ.collLiquidated,
  LQ.surplus,
]);

const OUT_BUCKETS = new Set<string>(
  [...liquityFlowBuckets(false), ...liquityFlowBuckets(false, "v1")].filter((b) => b.dir === "out").map((b) => b.key),
);

/** The debt's price on a day: $1 plus the interest its rate builds on the
 *  recorded debt from the Trove's last event to the day's end. */
function accrualFactor(rate: number, fee: number, sinceTs: number, atTs: number): number {
  const dt = Math.max(0, atTs - sinceTs);
  return 1 + ((rate + fee) / 100) * (dt / ONE_YEAR_S);
}

/** A Liquity-family Trove's liquidation level each day: the card's
 *  "Liquidates at" (debt × MCR ÷ collateral) replayed from the rows
 *  (`levelByDay`). After each event the level is its recorded balances',
 *  moved between events by the interest the debt builds (`accrualFactor`,
 *  the flows replay's), to each day's end. The MCR is the branch's
 *  (`troveLiquidationPrice`), or on a fork the one in force at that moment
 *  (`mcrAt`, a multiple: `forkMcrAt`). On an open Trove the last point is
 *  today's, at the live read's balances where the page has them, as the
 *  card's figure is. Null with no events or an unknown branch. */
export function liquityLiqLevel(
  events: LiquityFlowEvent[],
  o: {
    collateralType: string;
    now: number;
    live?: Pick<LiquityLive, "coll" | "debt"> | null;
    mcrAt?: (ts: number) => number;
    /** The branch's shutdown: interest stops there. */
    shutdownAt?: number | null;
    /** The level stops at the shutdown too, with no live point. */
    endsAtShutdown?: boolean;
    /** The level's formula names the MCR; else the Max LTV worked from it. */
    byMcr?: boolean;
    /** False on Liquity V1, which charges none. */
    interest?: boolean;
  },
): Pick<PriceLevel, "points" | "end" | "inputs"> | null {
  const stopped = o.shutdownAt != null && o.shutdownAt < o.now ? o.shutdownAt : null;
  const shutAt = o.endsAtShutdown ? stopped : null;
  // The debt at `t`: interest builds to the shutdown, and none after it.
  const owed = (e: LiquityFlowEvent, t: number) =>
    e.debtAfter * accrualFactor(e.rate, e.fee, e.ts, stopped == null ? t : Math.max(e.ts, Math.min(t, stopped)));
  const evs = replayLiquity(events)
    .map((r) => r.ev)
    .filter((e) => shutAt == null || e.ts <= shutAt);
  if (evs.length === 0 || (o.mcrAt == null && branchMcr(o.collateralType) == null)) return null;
  const mcrAt = o.mcrAt;
  const liq = (debt: number, coll: number, ts: number) =>
    mcrAt
      ? debt > 0 && coll > 0
        ? (debt * mcrAt(ts)) / coll
        : null
      : troveLiquidationPrice({ debt, collateral: coll, collateralType: o.collateralType });
  const steps = evs.map((e) => ({
    ts: e.ts,
    block: e.block,
    holds: e.collAfter > DUST && e.debtAfter > DUST,
    liquidation: e.kind === "liquidation",
    e,
  }));
  const inputs = (debt: number, coll: number, ts: number): ProvInput[] => {
    const mcr = mcrAt ? mcrAt(ts) : (branchMcr(o.collateralType) ?? 0);
    return [
      {
        label: "debt",
        value: amountText(debt),
        kind: "derived",
        ...(o.interest === false ? {} : { note: "with the interest built since the event" }),
      },
      { label: "collateral", value: amountText(coll), kind: "chain", pclass: "indexed" },
      {
        label: "MCR",
        value: `${Math.round(mcr * 1e4) / 100}%`,
        kind: "chain",
        pclass: "state",
        note: "the branch's minimum collateral ratio",
      },
      ...(o.byMcr || !mcr
        ? []
        : [
            {
              label: "Max LTV",
              value: fmtLtv(100 / mcr, 2),
              kind: "derived" as const,
              step: true as const,
              note: "1 ÷ MCR",
            },
          ]),
    ];
  };
  const eventInputs = ({ e }: (typeof steps)[number], t: number) => inputs(owed(e, t), e.collAfter, t);
  if (shutAt != null) {
    // The last point is the level at the shutdown; nothing is drawn after it.
    const level = levelByDay(steps, {
      now: shutAt,
      at: ({ e }, t) => liq(owed(e, t), e.collAfter, t),
      inputs: eventInputs,
    });
    return level && level.end === "today" ? { ...level, end: "shutdown" } : level;
  }
  return levelByDay(steps, {
    now: o.now,
    at: ({ e }, t) => liq(owed(e, t), e.collAfter, t),
    live: o.live?.coll != null && o.live.debt != null ? liq(o.live.debt, o.live.coll, o.now) : null,
    inputs: eventInputs,
    ...(o.live?.coll != null && o.live.debt != null ? { liveInputs: inputs(o.live.debt, o.live.coll, o.now) } : {}),
  });
}

/** The Trove's events as the Lifetime flows panel's timeline. Null with no
 *  events. */
export function liquityFlowTimeline(events: LiquityFlowEvent[], o: LiquityFlowOptions): FlowTimeline | null {
  const replayed = replayLiquity(events);
  if (replayed.length === 0) return null;
  const coll = `coll:${o.collSymbol}`;
  const debt = `debt:${o.debtSymbol}`;
  const family = o.family ?? "v2";
  const buckets = liquityFlowBuckets(o.surplusClaimed, family);
  const flowEvents: FlowEvent[] = replayed.map((row) => {
    const { ev, price, legs, borrowedPrice } = row;
    const moved = { coll: false, debt: false };
    for (const l of legs) {
      if (l.bucket === LQ.interest || l.bucket === LQ.batchFee) continue;
      if (COLL_BUCKETS.has(l.bucket)) moved.coll = true;
      else moved.debt = true;
    }
    // An event that records no price takes the last one recorded before it:
    // kept, both blocks named, not complete (ui-jobs 743). Liquity V2's WETH
    // close on a V1 day is the day-close basis: both blocks named, complete.
    const unpriced =
      borrowedPrice && price > 0 && (ev.collAfter > DUST || legs.some((l) => COLL_BUCKETS.has(l.bucket)));
    return {
      ...(unpriced
        ? {
            unsure: [
              {
                side: "collateral" as const,
                why: `${o.collSymbol} priced at ${row.priceDirection === "next" ? "the next" : "the last"} priced event's price: this event records none.`,
                held: true,
              },
            ],
          }
        : {}),
      id: ev.id,
      ts: ev.ts,
      block: ev.block,
      tick:
        ev.kind === "liquidation"
          ? "liquidation"
          : ev.kind === "redemption"
            ? "redemption"
            : ev.rateBy === "delegate"
              ? "rate-delegate"
              : ev.rateBy === "owner"
                ? "rate-owner"
                : moved.coll && moved.debt
                  ? "both"
                  : moved.coll
                    ? "collateral"
                    : "debt",
      legs: legs.map((l) => liquityLeg(row, l, o.collSymbol, o.debtSymbol, family, o.priceNote)),
      tx: ev.tx,
      // The card counts the owner's transactions; a redemption or a
      // liquidation is another party's.
      countsTx: ev.kind === "owner",
      balances: [
        { asset: coll, symbol: o.collSymbol, side: "collateral", amount: Math.max(0, ev.collAfter) },
        { asset: debt, symbol: o.debtSymbol, side: "debt", amount: Math.max(0, ev.debtAfter) },
      ],
      prices: [...(price > 0 ? [{ asset: coll, usd: price }] : []), { asset: debt, usd: 1 }],
    };
  });
  const days: FlowDayRow[] = daysFromEvents(
    buckets.map((b) => b.key),
    o.only ? flowEvents.filter((e) => e.id != null && o.only!.has(e.id)) : flowEvents,
  );

  const today = Math.floor(o.now / DAY_S);
  const last = replayed[replayed.length - 1].ev;
  const open = last.collAfter > DUST || last.debtAfter > DUST;
  // Interest stops accruing at the branch's shutdown.
  const accrueTo = (t: number) => (o.shutdownAt != null ? Math.min(t, o.shutdownAt) : t);
  const livePrice = o.live?.price != null && o.live.price > 0 ? o.live.price : null;

  // The collateral's recorded prices, by day (the last each day), the
  // branch's daily series over them where the page read it (a day's close),
  // and today's.
  // Each day's price with the block it was read at (null where none is known).
  const collObs = new Map<number, DayObs>();
  for (const r of replayed)
    if (!r.borrowedPrice && r.price > 0) {
      const d = Math.floor(r.ev.ts / DAY_S);
      collObs.set(d, [d, r.price, r.ev.block ?? null]);
    }
  const daily = (o.dailyColl ?? []).filter(([d, usd]) => d <= today && usd > 0);
  for (const [d, usd, block] of daily) collObs.set(d, [d, usd, block ?? null]);
  if (livePrice != null && open) collObs.set(today, [today, livePrice, null]);
  // The debt's price each day from the first event to today (or the day after
  // the last event on a closed Trove).
  const debtObs: [number, number][] = [];
  const firstDay = Math.floor(replayed[0].ev.ts / DAY_S);
  const endDay = open ? Math.max(today, Math.floor(last.ts / DAY_S) + 1) : Math.floor(last.ts / DAY_S) + 1;
  let ei = 0;
  for (let d = firstDay; d <= endDay; d++) {
    const end = Math.min((d + 1) * DAY_S, o.now);
    while (ei + 1 < replayed.length && replayed[ei + 1].ev.ts <= end) ei++;
    const e = replayed[ei].ev;
    debtObs.push([d, e.ts <= end ? accrualFactor(e.rate, e.fee, e.ts, accrueTo(end)) : 1]);
  }

  // Now: the live read where the page has one, else the last recorded
  // balances with the interest built since.
  const nowColl = open ? (o.live?.coll ?? last.collAfter) : 0;
  const nowDebt = open
    ? (o.live?.debt ?? last.debtAfter * accrualFactor(last.rate, last.fee, last.ts, accrueTo(o.now)))
    : 0;
  const lastRow = replayed[replayed.length - 1];
  const pricedNow = livePrice ?? lastRow.price;
  const pending: NonNullable<FlowTimeline["live"]["pending"]> = [];
  if (open && o.live) {
    if ((o.live.redistColl ?? 0) > DUST)
      pending.push({ bucket: LQ.redistColl, symbol: o.collSymbol, usd: (o.live.redistColl as number) * pricedNow });
    if ((o.live.redistDebt ?? 0) > DUST)
      pending.push({ bucket: LQ.redistDebt, symbol: o.debtSymbol, usd: o.live.redistDebt as number });
    if ((o.live.batchFee ?? 0) > DUST)
      pending.push({ bucket: LQ.batchFee, symbol: o.debtSymbol, usd: o.live.batchFee as number });
  }

  const priceMarks = o.priceView ? liquityPriceMarks(events, replayed, o, o.priceView.collateralType, daily) : null;

  return {
    buckets,
    days,
    // Each held figure a shown product (ui-jobs 743): the collateral at the
    // live price, at its read's block; with no live price, at the last
    // event's, its block named and not complete; the debt at its $1 face.
    live: {
      collateralUsd: shownUsd(nowColl, pricedNow),
      debtUsd: shownUsd(nowDebt, 1),
      assets: open
        ? [
            {
              side: "collateral",
              symbol: o.collSymbol,
              amount: nowColl,
              usd: shownUsd(nowColl, pricedNow),
              ...(pricedNow > 0
                ? {
                    priced:
                      livePrice != null
                        ? livePriced(livePrice, o.live?.block, o.now, {
                            source:
                              family === "v1"
                                ? "Liquity's PriceFeed lastGoodPrice now"
                                : (o.priceNote ?? "the branch PriceFeed's price now"),
                          })
                        : {
                            // The last event's price, carried: its block as
                            // its leg names it (A5).
                            day: Math.floor(o.now / DAY_S),
                            series: false,
                            price: pricedNow,
                            block: lastRow.borrowedPrice
                              ? lastRow.priceBlock
                              : lastRow.ev.priceFrom?.source === "v2-weth-day"
                                ? lastRow.ev.priceFrom.block
                                : lastRow.ev.block,
                            carried: true as const,
                          },
                  }
                : nowColl > 0
                  ? { unpriced: true as const }
                  : {}),
            },
            {
              side: "debt",
              symbol: o.debtSymbol,
              amount: nowDebt,
              usd: shownUsd(nowDebt, 1),
              priced: livePriced(1, null, o.now, { face: true }),
            },
          ]
        : [],
      ...(pending.length
        ? {
            pending,
            pendingFrom: {
              block: o.live?.block,
              ...(livePrice == null ? { price: "the price at its last event" } : {}),
            },
          }
        : {}),
    },
    ...estimatedNow(open, [last.collAfter, o.live?.coll], [last.debtAfter, o.live?.debt]),
    todayPrices: { [coll]: pricedNow, [debt]: 1 },
    dailyPrices: {
      [coll]: [...collObs.values()].sort((a, b) => a[0] - b[0]),
      [debt]: debtObs,
    },
    ...(daily.length > 0
      ? {
          priceSource: `Liquity V2 ${family === "v1" ? "WETH " : ""}branch PriceFeed, the last Trove operation's price each day`,
        }
      : {}),
    ...(priceMarks ? { priceMarks: { [coll]: priceMarks } } : {}),
    seriesCarry: true,
    carriedWhy: {
      [coll]:
        daily.length > 0
          ? `${family === "v1" ? "Liquity V2's WETH branch" : "the branch's daily price"} has none for this day, so it keeps the last price before it.`
          : `no daily price is recorded${family === "v1" ? "" : " for this branch"}, so a day between events keeps the last event's price.`,
    },
    // A closed Liquity V1 life is the page's whole position: its line ends
    // the day after its last event.
    today: family === "v1" && !open ? endDay : today,
    // Liquity V1's collateral is native ETH: its sentinel draws the plain mark.
    ...(family === "v1" ? { addresses: { [o.collSymbol]: NATIVE } } : {}),
    words:
      family === "v1"
        ? liquityV1FlowWords(daily.length > 0)
        : liquityFlowWords(o.collSymbol, o.debtSymbol, daily.length > 0),
  };
}

/** Liquity V1's level in the receipt: the 110 % line, and Recovery Mode,
 *  which the chart does not draw. */
const LIQUITY_V1_LEVEL_SUMMARY =
  "Liquidation price. The ETH price at which the Trove's collateral ratio reaches Liquity V1's 110% minimum; its debt × 110% ÷ its collateral. Below that price the Trove can be liquidated. Recovery Mode is not drawn: while the system's total collateral ratio is under 150%, a Trove under that total ratio can be liquidated too, and that line hangs on the whole system's collateral and debt, which the rows do not carry.";

/** Liquity V1's sentence in the charts' how-to-read. */
const LIQUITY_V1_LEVEL_HELP =
  "on the same days; the red line is where the Trove liquidates, its debt × 110% ÷ its collateral after each event. Recovery Mode, which lifts the line to the system's total ratio while that is under 150%, is not drawn.";

const pctOf = (m: number) => `${Math.round(m * 1000) / 10}%`;
const dayOf = (ts: number) =>
  new Date(ts * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** A fork's minimum through the life in words: each listed step, then today's. */
function forkMcrWords(f: LiquityForkLevel): string {
  const steps = [...(f.mcrBefore ?? [])].sort((a, b) => a.untilBlock - b.untilBlock);
  const lim = forkLimitOf(f);
  return [...steps.map((st) => `${lim(st.mcr)} until ${dayOf(st.untilTimestamp)}`), `${lim(f.mcr)} since`].join(", ");
}

/** A fork's limit as its docs state it (decision 0065): the Max LTV, 1 ÷ the
 *  MCR, or the MCR itself. */
function forkLimitOf(f: LiquityForkLevel): (mcr: number) => string {
  return liquityFamilyTerms(f.name).ltv ? (m) => fmtLtv(100 / m, 2) : pctOf;
}

/** Where a day's level rests on a Trove whose debt grows between its events. */
const TROVE_LEVEL_HERE = {
  live: "Here at the Trove's debt and collateral as the TroveManager reports them now, the card's figure.",
  read: "Here at the debt and collateral the Trove's event at block {block} recorded, the debt grown by its interest to the end of {day}.",
};

/** A fork's level in the receipt: the minimum in force each day, and what
 *  the catalog's list of minimums rests on. */
function forkLevelWords(
  f: LiquityForkLevel,
  symbol: string,
): Pick<PriceLevel, "formula" | "summary" | "here" | "formulaBefore"> {
  const t = liquityFamilyTerms(f.name);
  const lim = forkLimitOf(f);
  // The limit's short name in a sentence: "minimum", "MCR" or "Max LTV".
  const word = t.limitShort;
  const steps = [...(f.mcrBefore ?? [])].sort((a, b) => a.untilBlock - b.untilBlock);
  const formula = (m: number) =>
    t.ltv ? LTV_LIQUIDATION_PRICE_FORMULA : `${LIQUIDATION_PRICE_FORMULA.replace("MCR", pctOf(m))}`;
  const history =
    steps.length > 0
      ? `${f.name}'s governance moved this branch's ${word} (${forkMcrWords(f)}, each change read from the branch manager's log); each day is drawn against the ${word} in force at its end.`
      : f.stepsRead
        ? `No branch manager log has moved this branch's ${lim(f.mcr)} ${word}.`
        : `Today's ${lim(f.mcr)} ${word} is held across the life: no earlier value is listed for this branch.`;
  return {
    formula: formula(f.mcr),
    summary: t.ltv
      ? `Liquidation price. The ${symbol} price at which the Trove's LTV reaches the ${f.name} branch's Max LTV; its debt ÷ (its collateral × the Max LTV). Below that price the Trove can be liquidated. ${history}`
      : `Liquidation price. The ${symbol} price at which the Trove's ${t.ratioText} reaches the ${f.name} branch's ${word}; its debt × the ${word} ÷ its collateral. Below that price the Trove can be liquidated. ${history}`,
    here: TROVE_LEVEL_HERE,
    ...(steps.length > 0
      ? {
          formulaBefore: steps.map((st) => ({
            untilDay: Math.floor(st.untilTimestamp / DAY_S),
            formula: formula(st.mcr),
          })),
        }
      : {}),
  };
}

/** A fork's sentence in the charts' how-to-read. */
function forkLevelHelp(f: LiquityForkLevel): string {
  const t = liquityFamilyTerms(f.name);
  const lim = forkLimitOf(f);
  const word = t.limitShort;
  const at =
    (f.mcrBefore?.length ?? 0) > 0
      ? `at the ${word} in force each day (${forkMcrWords(f)})`
      : f.stepsRead
        ? `at the branch's ${lim(f.mcr)} ${t.ltv ? word : t.limitText}, which no governance log has moved`
        : `at today's ${lim(f.mcr)} ${word}, held across the life`;
  const priced = f.pricedRows
    ? ` The branch PriceFeed's price is recorded on the Trove's ${f.pricedRows} alone, and today's is read live; between them the last one is carried.`
    : "";
  const how = t.ltv ? "its debt ÷ (its collateral × the Max LTV)" : `its debt × the ${word} ÷ its collateral`;
  return `on the same days; the red line is where the Trove liquidates, ${how} after each event, ${at}.${priced}`;
}

/** Liquity V2's price view marks for the collateral: each row's price on
 *  its day (a redemption's with its redemption price), the liquidation level
 *  (`liquityLiqLevel`), and the days before the branch's daily series, which
 *  the rows alone price. */
function liquityPriceMarks(
  events: LiquityFlowEvent[],
  replayed: LiquityReplayed[],
  o: LiquityFlowOptions,
  collateralType: string,
  daily: DayObs[],
): PriceMarks {
  const marks: NonNullable<PriceMarks["events"]> = [];
  for (const { ev, borrowedPrice, price } of replayed) {
    if (borrowedPrice || !(price > 0)) continue;
    marks.push({
      day: Math.floor(ev.ts / DAY_S),
      price,
      block: ev.block ?? null,
      tone: ev.kind === "liquidation" ? "liquidation" : ev.kind === "redemption" ? "redemption" : "event",
      ...(ev.kind === "redemption" && ev.redemptionPrice != null && ev.redemptionPrice > 0
        ? { redemptionPrice: ev.redemptionPrice }
        : {}),
    });
  }
  const fork = o.priceView?.fork;
  const level = liquityLiqLevel(events, {
    collateralType,
    now: o.now,
    live: o.live,
    shutdownAt: o.shutdownAt,
    endsAtShutdown: o.levelEndsAtShutdown,
    byMcr: fork ? !liquityFamilyTerms(fork.name).ltv : o.family === "v1",
    ...(o.family === "v1" ? { interest: false } : {}),
    ...(fork ? { mcrAt: (ts: number) => forkMcrAt(fork, { timestamp: ts }) } : {}),
  });
  // The how-to-read says where a level cut short by the shutdown ends, or that
  // a level running on past it takes no more interest.
  const shutWords =
    level?.end === "shutdown" && o.shutdownAt != null
      ? ` It ends on ${formatDate(o.shutdownAt)}, when the branch shut down.`
      : level?.end === "today" && o.shutdownAt != null
        ? ` Interest stopped on ${formatDate(o.shutdownAt)}, when the branch shut down.`
        : "";
  const mcrPct = getLiquidationThreshold(collateralType);
  const v1 = o.family === "v1";
  const firstDay = Math.floor(replayed[0].ev.ts / DAY_S);
  const dailyFrom = daily[0]?.[0];
  const today = Math.floor(o.now / DAY_S);
  const sparseBefore = dailyFrom == null ? today + 1 : firstDay < dailyFrom ? dailyFrom : undefined;
  return {
    events: marks,
    ...(level && fork
      ? { level: { ...level, ...forkLevelWords(fork, collateralType) }, help: forkLevelHelp(fork) + shutWords }
      : level
        ? {
            level: {
              ...level,
              ...(v1
                ? {
                    formula: `${LIQUIDATION_PRICE_FORMULA.replace("MCR", `${mcrPct}%`)}`,
                    summary: LIQUITY_V1_LEVEL_SUMMARY,
                    here: {
                      live: "Here at the Trove's entire debt and collateral as the TroveManager reports them now, the card's figure.",
                      read: "Here at the debt and collateral the Trove's event at block {block} recorded; redistributions not yet applied to the Trove land at its next event.",
                    },
                  }
                : {
                    // Liquity V2: the level in LTV terms, as its docs state
                    // the limit (decision 0065).
                    formula: LTV_LIQUIDATION_PRICE_FORMULA,
                    summary: ltvLiquidationPriceSummary(collateralType, collateralType),
                    here: TROVE_LEVEL_HERE,
                  }),
            },
          }
        : {}),
    ...(v1 && level ? { help: LIQUITY_V1_LEVEL_HELP } : {}),
    ...(!v1 && !fork && shutWords
      ? { help: `on the same days; the red line is where the position liquidates.${shutWords}` }
      : {}),
    ...(sparseBefore != null ? { sparseBefore } : {}),
  };
}

/** The Trove's events as the event cards' sums read them (lib/shared/flow-focus.ts):
 *  each event's legs in USD at its price, ascending in the replay's order,
 *  the same legs the day rows add up. Each card states its row's recorded
 *  balances, so each sum closes at its event and carries no `tx`: with one,
 *  a transaction that touches the Trove twice (two redemptions, a leave and
 *  an adjust) runs the first card's sum on to the second event. Each side's
 *  USD just before and after the event is its recorded balance at its price,
 *  less its legs. Liquity V2's debt counts the interest and management fee
 *  accrued since the previous event as part of the event's move, so its before
 *  is the debt recorded at the previous event (ui-jobs 285); V1 has none. */
export function liquityFocusEvents(
  events: LiquityFlowEvent[],
  collSymbol: string,
  debtSymbol: string,
  family: LiquityFamily = "v2",
): FocusEvent[] {
  return replayLiquity(events).map((r) => {
    let collMove = 0;
    let debtMove = 0;
    for (const l of r.legs) {
      const sign = OUT_BUCKETS.has(l.bucket) ? -1 : 1;
      if (COLL_BUCKETS.has(l.bucket)) collMove += sign * l.amount;
      else if (family === "v2" || (l.bucket !== LQ.interest && l.bucket !== LQ.batchFee)) debtMove += sign * l.amount;
    }
    const collAfter = Math.max(0, r.ev.collAfter);
    const debtAfter = Math.max(0, r.ev.debtAfter);
    return {
      id: r.ev.id,
      ts: r.ev.ts,
      legs: r.legs.map((l) => liquityLeg(r, l, collSymbol, debtSymbol, family)),
      sides: {
        collateral: {
          // No price on the Trove: not a number, never $0; usdShown reads it
          // as no figure, and the token sums stand (ui-jobs 743).
          before: r.price > 0 ? shownUsd(Math.max(0, collAfter - collMove), r.price) : Number.NaN,
          after: r.price > 0 ? shownUsd(collAfter, r.price) : Number.NaN,
          amount: collMove,
          symbol: collSymbol,
          held: collAfter,
        },
        debt: {
          before: shownUsd(Math.max(0, debtAfter - debtMove), 1),
          after: shownUsd(debtAfter, 1),
          amount: debtMove,
          symbol: debtSymbol,
          held: debtAfter,
        },
      },
      // Liquity V1 has no rate: its debt stays as its last event left it.
      ...(family === "v2" ? { rate: r.ev.rate + r.ev.fee } : {}),
    };
  });
}

/** The panel's words for a Trove; `daily`: the collateral between events is
 *  at the branch's daily price. */
export function liquityFlowWords(
  collSymbol: string,
  debtSymbol: string,
  daily = false,
): NonNullable<FlowTimeline["words"]> {
  return {
    nouns: { position: "Trove" },
    held: "Still deposited",
    restBySide: { collateral: "Market move", debt: "Interest since the last event" },
    restNote: {
      collateral: `the change in ${collSymbol}'s price since each flow`,
      debt: "the interest built up on the recorded debt since the Trove's last event",
    },
    basis: {
      collateral: "Each flow is valued at the branch's price when it happened.",
      debt: `Debt is counted at ${debtSymbol}'s $1 face.`,
    },
    heldBasis: {
      collateral: daily
        ? `the ${collSymbol} the Trove held after its last event by then, at the branch's price at the close of that day (the last any Trove's operation on the branch recorded that day).`
        : `the ${collSymbol} the Trove held after its last event by then, at the branch's price that event or a later one recorded.`,
      debt: `the ${debtSymbol} debt the Trove's last event recorded by then, plus the interest its rate built on it to the end of that day.`,
    },
    linePrices: daily
      ? `with the collateral at the branch's price at each day's close and the debt at $1 plus the interest built since`
      : `with the collateral at the branch's price on the Trove's latest event by then and the debt at $1 plus the interest built since`,
    moment: {
      face: ["debt"],
      yearSeconds: ONE_YEAR_S,
      noPrice: {
        collateral: `The branch's daily price for ${collSymbol} is not recorded yet, so the collateral is stated in ${collSymbol} only.`,
      },
      notes: [
        "Redistribution from other Troves' liquidations not yet applied to this Trove is not included: it lands on the Trove at its next event.",
      ],
    },
  };
}

/** The panel's words for a Liquity V1 Trove: ETH at Liquity's price feed,
 *  LUSD at its face, no interest. `daily`: the page read ETH's daily price. */
export function liquityV1FlowWords(daily = false): NonNullable<FlowTimeline["words"]> {
  return {
    nouns: { position: "Trove" },
    held: "Still deposited",
    restBySide: { collateral: "Market move", debt: "Unrecorded change" },
    restNote: {
      collateral: "the change in ETH's price since each flow",
      debt: "zero, since Liquity V1 charges no interest and each event records the debt after it",
    },
    basis: {
      collateral: "Each flow is valued at Liquity's ETH price at its block.",
      debt: "Debt is counted at LUSD's $1 face.",
    },
    heldBasis: {
      collateral: daily
        ? "the ETH the Trove held after its last event by then, at ETH's price at the close of that day where one is recorded (from 19 May 2025), else at the price of its latest event."
        : "the ETH the Trove held after its last event by then, at the price of its latest event.",
      debt: "the LUSD debt the Trove's last event recorded.",
    },
    linePrices: daily
      ? "with ETH at each day's closing price where one is recorded (from 19 May 2025), else at the Trove's latest event's price, and LUSD at $1"
      : "with ETH at the price of the Trove's latest event by then and LUSD at $1",
    moment: {
      face: ["debt"],
      noPrice: {
        collateral: "No ETH price is recorded for this day, so the collateral is stated in ETH only.",
      },
      notes: [
        "Redistribution from other Troves' liquidations not yet applied to this Trove is not included: it lands on the Trove at its next event.",
      ],
    },
  };
}

// ── The lanes ────────────────────────────────────────────────────────────

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const numOrNull = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** A raw integer string at `scale` decimals, else the display float. */
function rawAt(raw: string | undefined, scale: number, float: number): number {
  if (raw != null && /^-?\d+$/.test(raw)) {
    const neg = raw.startsWith("-");
    const digits = (neg ? raw.slice(1) : raw).padStart(scale + 1, "0");
    const v = Number(`${digits.slice(0, -scale)}.${digits.slice(-scale)}`);
    return neg ? -v : v;
  }
  return num(float);
}
const raw18 = (raw: string | undefined, float: number) => rawAt(raw, 18, float);
const raw16 = (raw: string | undefined, float: number) => rawAt(raw, 16, float);

/** Liquity V2's trove events. */
export function liquityV2FlowEvents(events: BaseActivityEvent[]): LiquityFlowEvent[] {
  const out: LiquityFlowEvent[] = [];
  let fee = 0;
  let prev = { coll: 0, debt: 0, rate: 0 };
  let shares: string | undefined = "0";
  let prevEvent: BaseActivityEvent | undefined;
  const sorted = [...events].sort(
    (a, b) => a.timestamp - b.timestamp || a.blockNumber - b.blockNumber || compareWithinBlock(a, b),
  );
  for (const e of sorted) {
    if (!isLiquityEvent(e)) continue;
    const c = e.context.data;
    const op = c.troveOperation;
    // A row with no after-state (a bare transfer) leaves the balances as they were.
    // The raw integers where the row carries them: the floats are rounded
    // for display (the debt to cents), which the interest, a remainder of
    // four of them, would pick up event by event.
    const st = c.stateAfter;
    const after = st
      ? {
          coll: raw18(st.raw?.coll, st.coll),
          debt: raw18(st.raw?.debt, st.debt),
          rate: raw16(st.raw?.annualInterestRate, st.annualInterestRate),
        }
      : prev;
    prev = after;
    if (st) shares = c.isInBatch ? st.raw?.batchDebtShares : "0";
    // The batch's fee is on its BatchUpdated rows; it stands until the next.
    if (c.batchUpdate) fee = num(c.batchUpdate.annualManagementFee);
    if (!c.isInBatch) fee = 0;
    // A batch manager's rate change carries no TroveOperation log; inside the
    // 7-day cooldown its upfront fee is the share of the debt's move that the
    // event row's split (batchRateDebtMove) names.
    const upfrontFee = op
      ? raw18(op.raw?.debtIncreaseFromUpfrontFee, op.debtIncreaseFromUpfrontFee)
      : (batchRateDebtMove(c, prevEvent, e)?.upfront ?? 0);
    prevEvent = e;
    out.push({
      id: e.id,
      ts: e.timestamp,
      block: e.blockNumber,
      tx: e.txHash,
      kind:
        c.operation === "redeemCollateral"
          ? "redemption"
          : c.operation === "liquidate"
            ? "liquidation"
            : c.eventType === "trove" || c.eventType === "transfer"
              ? "owner"
              : "other",
      collAfter: after.coll,
      debtAfter: after.debt,
      ...(c.stateBefore
        ? {
            collBefore: raw18(c.stateBefore.raw?.coll, c.stateBefore.coll),
            debtBefore: raw18(c.stateBefore.raw?.debt, c.stateBefore.debt),
          }
        : {}),
      collOp: op ? raw18(op.raw?.collChangeFromOperation, op.collChangeFromOperation) : null,
      debtOp: op ? raw18(op.raw?.debtChangeFromOperation, op.debtChangeFromOperation) : null,
      upfrontFee,
      collFromRedist: op ? raw18(op.raw?.collIncreaseFromRedist, op.collIncreaseFromRedist) : 0,
      debtFromRedist: op ? raw18(op.raw?.debtIncreaseFromRedist, op.debtIncreaseFromRedist) : 0,
      surplus: c.liquidation ? num(c.liquidation.collSurplus) : 0,
      ...(liquityV2LiquidationSplit(c)?.state === "unread" ? { surplusUnread: true as const } : {}),
      price: c.collateralPrice > 0 ? c.collateralPrice : null,
      ...(c.redemption && c.redemption.redemptionPrice > 0 ? { redemptionPrice: c.redemption.redemptionPrice } : {}),
      rate: after.rate,
      fee,
      rateBy: rateByOf(c.operation),
      ...(shares != null ? { batchSharesAfter: shares } : {}),
    });
  }
  return out;
}

/** The fork context the three fork lanes share (Ebisu, Asymmetry,
 *  Basedollar). */
interface ForkCtx {
  eventType: string;
  collDelta: string;
  debtDelta: string;
  collAfter: string;
  debtAfter: string;
  collBefore: string;
  debtBefore: string;
  interestRate?: string;
  isBatched: boolean;
  priceAtBlock?: LiquityForkPriceAtBlock;
  operation?: {
    debtFromOperation: string;
    debtUpfrontFee: string;
    debtFromRedist: string;
    collFromOperation: string;
    collFromRedist: string;
  };
  liquidation?: { collSurplus: string };
  batchRate?: { managementFee: string };
}

/** A fork's trove events, through the lane's guard. */
export function liquityForkFlowEvents(
  events: BaseActivityEvent[],
  is: (e: BaseActivityEvent) => boolean,
): LiquityFlowEvent[] {
  const out: LiquityFlowEvent[] = [];
  let fee = 0;
  const sorted = [...events].sort(
    (a, b) => a.timestamp - b.timestamp || a.blockNumber - b.blockNumber || compareWithinBlock(a, b),
  );
  for (const e of sorted) {
    if (!is(e)) continue;
    const c = (e.context as { data: ForkCtx }).data;
    // A transfer row moves nothing and carries no price of its own; left in,
    // a fully priced Trove would read as having an unpriced event.
    if (c.eventType === "transferTrove") continue;
    const op = c.operation;
    if (c.batchRate) fee = num(c.batchRate.managementFee);
    if (!c.isBatched) fee = 0;
    out.push({
      id: e.id,
      ts: e.timestamp,
      block: e.blockNumber,
      tx: e.txHash,
      kind:
        c.eventType === "redeemCollateral"
          ? "redemption"
          : c.eventType === "liquidate"
            ? "liquidation"
            : c.eventType === "setBatchManagerAnnualInterestRate" || c.eventType === "lowerBatchManagerAnnualFee"
              ? "other"
              : "owner",
      collAfter: num(c.collAfter),
      debtAfter: num(c.debtAfter),
      collBefore: num(c.collBefore),
      debtBefore: num(c.debtBefore),
      collOp: op ? numOrNull(op.collFromOperation) : null,
      debtOp: op ? numOrNull(op.debtFromOperation) : null,
      upfrontFee: op ? num(op.debtUpfrontFee) : 0,
      collFromRedist: op ? num(op.collFromRedist) : 0,
      debtFromRedist: op ? num(op.debtFromRedist) : 0,
      surplus: c.liquidation ? num(c.liquidation.collSurplus) : 0,
      ...(forkLiquidationSplit(c)?.state === "unread" ? { surplusUnread: true as const } : {}),
      exact: {
        collAfter: c.collAfter,
        debtOp: op?.debtFromOperation,
        collFromRedist: op ? op.collFromRedist : "0",
        upfrontFee: op ? op.debtUpfrontFee : "0",
        surplus: c.liquidation ? c.liquidation.collSurplus : "0",
      },
      price: c.priceAtBlock?.usd != null && c.priceAtBlock.usd > 0 ? c.priceAtBlock.usd : null,
      ...(c.priceAtBlock?.source === "redemption-event-price"
        ? { priceFrom: { source: "redemption-log" as const } }
        : {}),
      rate: num(c.interestRate),
      fee,
      rateBy: rateByOf(c.eventType),
      ...(c.eventType === "setInterestBatchManager" || c.eventType === "openTroveAndJoinBatch"
        ? { joinsBatch: true as const }
        : {}),
    });
  }
  return out;
}

/** How many of the Trove's events carry no price of their own. */
export function unpricedEvents(events: LiquityFlowEvent[]): number {
  return events.filter((e) => !(e.price != null && e.price > 0)).length;
}
