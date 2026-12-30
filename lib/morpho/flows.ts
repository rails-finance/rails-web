// Lifetime flows for a Morpho Blue position, a (market, wallet) pair: the
// page's rows replayed into the day rows the Lifetime flows panel reads
// (lib/shared/flows-timeline.ts; rails-ops reference/lifetime-flows-scrubber.md,
// "Morpho").
// ----------------------------------------------------------------------------
// Token units by charter. Morpho Blue prices nothing in USD: a market's oracle
// prices its collateral in its loan token. So the bars and the line are in the
// loan token (`FlowTimeline.unit`), and the collateral is converted at the
// market's oracle price once a UTC day (lib/morpho/price-days.ts): at the day's
// close, from the daily store, on Ethereum; at the block of the day's last event
// where the store has none, from /api/chain/morpho/prices. A liquidation row
// carries the price it ran on (server mig 112).
//
// Each row states the position after it, as the market's totals price its
// shares (toAssetsUp on the debt, toAssetsDown on the supply), and the same
// just before it, so the replay splits every move exactly:
//
//     debt before − debt after the last row   = interest accrued between
//     debt after − debt before                = the act (borrow, repay, the
//                                                liquidation's repaid debt and
//                                                bad debt)
//     supply before − supply after the last row = interest earned between,
//                                                less bad debt the market
//                                                socialised (a loss shows as
//                                                bad debt)
//     supply after − supply before            = the act (supply, withdraw)
//
// A liquidation that leaves no collateral writes the rest of the debt off as
// bad debt: what the liquidator repaid is the seized collateral at the oracle
// price over the liquidation incentive (Morpho.sol's arithmetic, to a few base
// units), and the rest of the debt it cleared is bad debt.
//
// Between events the debt and the supply grow at the rate the market paid
// between those two events (the next event's interest over the balance and
// the time), and after the last event at the market's rate now. The
// collateral takes the store's price each day, and where it has none keeps the
// price of its latest priced day.
//
// Pure: tested offline in scripts/verify/verify-morpho-flows.ts.

import { actedByOther } from "@/lib/shared/external-actor";
import { morphoAdapterRule } from "@/lib/morpho/adapters";
import type { FlowBucket, FlowDayRow, FlowEvent, FlowLeg, FlowTimeline, FlowUnsure } from "@/lib/shared/flows-timeline";
import { accountLifeRows, type AccountLife, type AccountLifeRows } from "@/lib/aave-family/account-lives";
import { daysFromEvents, estimatedNow, unitScaleFor } from "@/lib/shared/flows-timeline";
import type { FocusEvent } from "@/lib/shared/flow-focus";
import type { BaseActivityEvent, MorphoContext, MorphoEventType } from "@/lib/shared/types/event-shape";
import { isMorphoEvent } from "@/lib/shared/types/event-shape";
import { morphoPriceHelp } from "@/lib/morpho/flows-health";
import type { MorphoClosePrice, MorphoDayMiss } from "@/lib/morpho/price-days";
import { NEAR_DAYS, nearestRead } from "@/lib/shared/near-price";
import type { DayObs, PriceStands } from "@/lib/shared/price-series";
import { formatDate } from "@/lib/date";

const DAY_S = 86_400;
const ONE_YEAR_S = 31_557_600;
const DUST = 1e-12;

/** Bucket keys. */
export const MO = {
  collIn: "mo-coll-in",
  collOut: "mo-coll-out",
  collSeized: "mo-coll-seized",
  supplied: "mo-supplied",
  earned: "mo-earned",
  withdrawn: "mo-withdrawn",
  supplyLoss: "mo-supply-loss",
  borrowed: "mo-borrowed",
  accrued: "mo-accrued",
  repaid: "mo-repaid",
  debtLiquidated: "mo-debt-liquidated",
  badDebt: "mo-bad-debt",
  // Lido Lend's settlements (lib/lido-lend/flows.ts): a lender's supply
  // cancels a borrower's debt and takes collateral at the oracle's price.
  // No Morpho Blue row is a settlement.
  collSettled: "mo-coll-settled",
  debtSettled: "mo-debt-settled",
  supplySettled: "mo-supply-settled",
} as const;

const COLL_KEYS = new Set<string>([MO.collIn, MO.collOut, MO.collSeized, MO.collSettled]);
const SUPPLY_KEYS = new Set<string>([MO.supplied, MO.earned, MO.withdrawn, MO.supplyLoss, MO.supplySettled]);
const SETTLE_KEYS = new Set<string>([MO.collSettled, MO.debtSettled, MO.supplySettled]);
const OUT_KEYS = new Set<string>([
  MO.collOut,
  MO.collSeized,
  MO.withdrawn,
  MO.supplyLoss,
  MO.repaid,
  MO.debtLiquidated,
  MO.badDebt,
  ...SETTLE_KEYS,
]);
const ACCRUAL_KEYS = new Set<string>([MO.earned, MO.accrued, MO.supplyLoss]);

/** Which sides of a Morpho position the page draws: the borrower's
 *  collateral and debt, the lender's supply, or both. */
export interface MorphoRoles {
  borrower: boolean;
  lender: boolean;
  /** A settlement moved the position (Lido Lend only). */
  settled?: boolean;
}

/** The buckets in drawing order. A lender's supply sits on the collateral
 *  side: it is what the position holds in the market. */
export function morphoFlowBuckets(roles: MorphoRoles): FlowBucket[] {
  const out: FlowBucket[] = [];
  if (roles.borrower)
    out.push(
      { key: MO.collIn, label: "Collateral supplied", event: "Supply collateral", side: "collateral", dir: "in" },
      {
        key: MO.collOut,
        label: "Collateral withdrawn",
        event: "Withdraw collateral",
        side: "collateral",
        dir: "out",
      },
      {
        key: MO.collSeized,
        label: "Seized in liquidations",
        event: "Liquidation",
        side: "collateral",
        dir: "out",
        tone: "liquidation",
        hatch: "forward",
        link: "liquidation",
      },
    );
  if (roles.borrower && roles.settled)
    out.push({
      key: MO.collSettled,
      label: "Taken in settlements",
      event: "Settlement",
      side: "collateral",
      dir: "out",
      tone: "redemption",
      hatch: "forward",
      link: "settlement",
      ledgerLabel: "Settled",
    });
  if (roles.lender)
    out.push(
      {
        key: MO.supplied,
        label: "Supplied",
        event: "Supply",
        side: "collateral",
        dir: "in",
        ...(roles.borrower ? { hatch: "grid" as const } : {}),
      },
      // Interest is dashed (rails-ops reference/lifetime-flows-scrubber.md):
      // the event's own words name none, since it moves on most events.
      {
        key: MO.earned,
        label: "Interest earned",
        event: "",
        flow: "interest",
        side: "collateral",
        dir: "in",
        hatch: "dashes",
      },
      {
        key: MO.withdrawn,
        label: roles.borrower ? "Supply withdrawn" : "Withdrawn",
        event: "Withdraw",
        side: "collateral",
        dir: "out",
        ...(roles.borrower ? { hatch: "cross" as const } : {}),
      },
      {
        key: MO.supplyLoss,
        label: "Bad debt realized",
        event: "",
        flow: "movement",
        side: "collateral",
        dir: "out",
        tone: "liquidation",
        hatch: "vertical",
      },
    );
  if (roles.lender && roles.settled)
    out.push({
      key: MO.supplySettled,
      label: "Exchanged in settlements",
      event: "Settlement",
      side: "collateral",
      dir: "out",
      hatch: "horizontal",
    });
  if (roles.borrower)
    out.push(
      { key: MO.borrowed, label: "Borrowed", event: "Borrow", side: "debt", dir: "in" },
      {
        key: MO.accrued,
        label: "Interest accrued",
        event: "",
        flow: "interest",
        side: "debt",
        dir: "in",
        hatch: "dashes",
      },
      { key: MO.repaid, label: "Repaid", event: "Repay", side: "debt", dir: "out" },
      {
        key: MO.debtLiquidated,
        label: "Repaid by liquidators",
        event: "Liquidation",
        side: "debt",
        dir: "out",
        tone: "liquidation",
        hatch: "forward",
        link: "liquidation",
      },
      {
        key: MO.badDebt,
        label: "Bad debt",
        event: "Bad debt",
        side: "debt",
        dir: "out",
        tone: "liquidation",
        hatch: "dots",
        link: "liquidation",
      },
    );
  if (roles.borrower && roles.settled)
    out.push({
      key: MO.debtSettled,
      label: "Cancelled in settlements",
      event: "Settlement",
      side: "debt",
      dir: "out",
      tone: "redemption",
      hatch: "forward",
      link: "settlement",
      ledgerLabel: "Settled",
    });
  return out;
}

/** One row of a Morpho position, in human units. */
export interface MorphoFlowEvent {
  id: string;
  /** Unix seconds. */
  ts: number;
  block: number;
  tx?: string;
  kind: MorphoEventType;
  /** The collateral after the row, and its signed move (collateral token). */
  collAfter: number | null;
  collDelta: number;
  /** What the position owed just before and after the row (loan token):
   *  borrow shares at the market's totals; the principal where the answer
   *  carries no totals. */
  debtBefore: number | null;
  debtAfter: number | null;
  /** The supply just before and after the row, at the market's totals. */
  supplyBefore: number | null;
  supplyAfter: number | null;
  /** A supply or withdraw's own amount (loan token), for a row whose supply
   *  is the principal (no totals). */
  assetsDelta: number;
  /** A liquidation's |borrow delta|: repaid plus any bad debt. */
  loanRepaid: number;
  /** The market oracle (loan token per collateral token): a liquidation's
   *  price, else the row's day's, where either is known. */
  price: number | null;
  /** A sender and caller both other than the owner (the card's
   *  `externalActor` verdict). */
  byOther?: boolean;
  /** Lido Lend: the row is a settlement, on the borrower's side (its
   *  collateral taken and debt cancelled) or a lender's (its supply
   *  exchanged for collateral). */
  settled?: "borrower" | "lender";
  /** Lido Lend: the vault shares a row moved (signed) whose own rate was not
   *  stored. Its supply is at the rate of the row at `ts`, null with none. */
  carriedRate?: { shares: number; ts: number | null };
}

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** The page's rows as the replay reads them, oldest first; `chainId` the
 *  page's chain, whose adapter rule judges `byOther`; `prices` each row's day
 *  price, by block (`morphoDayPriceMap`). */
export function morphoFlowEvents(
  events: BaseActivityEvent[],
  chainId: number,
  prices?: Map<number, number> | null,
): MorphoFlowEvent[] {
  const rule = morphoAdapterRule(chainId);
  // The served order within a block is the chain's (transaction, then log);
  // a newest-first list is turned round first, and the sort is stable.
  const rows = events.filter(isMorphoEvent);
  if (rows.length > 1 && rows[0].blockNumber > rows[rows.length - 1].blockNumber) rows.reverse();
  rows.sort((a, b) => a.blockNumber - b.blockNumber);
  return rows.map((e) => {
    const c = e.context.data as MorphoContext;
    const delta = num(c.assetsDelta) ?? 0;
    const stored = c.oraclePriceAtBlock?.loanPerCollateral;
    const read = prices?.get(e.blockNumber);
    return {
      id: e.id,
      ts: e.timestamp,
      block: e.blockNumber,
      tx: e.txHash,
      kind: c.eventType,
      collAfter: num(c.collateralAfter),
      collDelta: c.side === "collateral" ? delta : 0,
      debtBefore: num(c.debtBefore),
      debtAfter: num(c.debtAfter) ?? num(c.borrowedAfter),
      supplyBefore: num(c.supplyBefore),
      supplyAfter: num(c.suppliedAfter),
      assetsDelta: c.side === "loan" ? delta : 0,
      loanRepaid: num(c.loanRepaid) ?? 0,
      price: stored != null && stored > 0 ? stored : read != null && read > 0 ? read : null,
      byOther: actedByOther({ txFrom: c.txFrom, poolCaller: c.caller, action: c.eventType }, e.wallet, rule),
    };
  });
}

/** The liquidation incentive factor for a market's LLTV (Morpho.sol). */
export function morphoLif(lltv: number): number {
  return Math.min(1.15, 1 / (1 - 0.3 * (1 - lltv)));
}

/** A replayed row's legs in token units, by bucket. */
export interface MorphoReplayed {
  ev: MorphoFlowEvent;
  /** The oracle price the row is valued at, and whether it was the row's
   *  or its day's (else the nearest within 7 days, from the UTC day `near`);
   *  null where there is none that near. */
  price: number | null;
  ownPrice: boolean;
  near?: number;
  legs: { bucket: string; amount: number }[];
  /** Balances after the row. */
  coll: number;
  debt: number;
  supply: number;
}

/** A price of the past: when it was, its UTC day, and the block it was read at. */
interface PastPrice {
  at: number;
  day: number;
  price: number;
  block: number | null;
}

/** The past's prices, one a day, oldest first: the store's close, else the
 *  day's last row with a price. */
function pastPrices(events: readonly MorphoFlowEvent[], closes?: readonly MorphoClosePrice[]): PastPrice[] {
  const out = new Map<number, PastPrice>();
  for (const e of events) {
    const day = Math.floor(e.ts / DAY_S);
    if (e.price != null && e.price > 0) out.set(day, { at: e.ts, day, price: e.price, block: e.block });
  }
  for (const [day, price, block] of closes ?? []) out.set(day, { at: (day + 1) * DAY_S, day, price, block });
  return [...out.values()].sort((a, b) => a.at - b.at);
}

/** The per-row replay. `lltv` sizes a bad-debt liquidation's repaid part. A row
 *  with no price takes the nearest of the rows' and `closes` within 7 days,
 *  else none. */
export function replayMorpho(
  events: MorphoFlowEvent[],
  lltv: number,
  o: { closes?: readonly MorphoClosePrice[] } = {},
): MorphoReplayed[] {
  const lif = morphoLif(lltv);
  const past = pastPrices(events, o.closes);
  let coll = 0;
  let debt = 0;
  let supply = 0;
  const out: MorphoReplayed[] = [];
  for (const ev of events) {
    const own = ev.price != null && ev.price > 0;
    const near = own ? undefined : nearestRead(past, ev.ts).read;
    const price = own ? (ev.price as number) : (near?.price ?? null);
    const legs: { bucket: string; amount: number }[] = [];
    const add = (bucket: string, amount: number) => {
      if (Math.abs(amount) > DUST) legs.push({ bucket, amount });
    };
    // Collateral: the recorded balance where the row states it.
    const collAfter = ev.collAfter ?? Math.max(0, coll + ev.collDelta);
    const dColl = collAfter - coll;
    if (ev.kind === "liquidation") add(MO.collSeized, -dColl);
    else if (ev.settled === "borrower" && dColl < 0) add(MO.collSettled, -dColl);
    else if (dColl > 0) add(MO.collIn, dColl);
    else add(MO.collOut, -dColl);
    // Debt: interest since the last row, then the act.
    const debtAfter = ev.debtAfter ?? debt;
    const debtBefore = ev.debtBefore ?? debt;
    add(MO.accrued, debtBefore - debt);
    const act = debtAfter - debtBefore;
    if (ev.kind === "liquidation") {
      const cleared = Math.max(0, -act);
      // No collateral left: the rest of the debt is written off.
      const seizedValue = (-dColl * (price ?? 0)) / lif;
      const bad = collAfter <= DUST && debtAfter <= DUST && (price ?? 0) > 0 ? Math.max(0, cleared - seizedValue) : 0;
      add(MO.debtLiquidated, cleared - bad);
      add(MO.badDebt, bad);
      if (act > 0) add(MO.borrowed, act);
    } else if (act > 0) add(MO.borrowed, act);
    else if (ev.settled === "borrower") add(MO.debtSettled, -act);
    else add(MO.repaid, -act);
    // Supply: interest (or a loss) since the last row, then the act.
    let supplyAfter = supply;
    if (ev.supplyAfter != null && ev.supplyBefore != null) {
      const gap = ev.supplyBefore - supply;
      if (gap >= 0) add(MO.earned, gap);
      else add(MO.supplyLoss, -gap);
      const sAct = ev.supplyAfter - ev.supplyBefore;
      if (sAct > 0) add(MO.supplied, sAct);
      else if (ev.settled === "lender") add(MO.supplySettled, -sAct);
      else add(MO.withdrawn, -sAct);
      supplyAfter = ev.supplyAfter;
    } else if (ev.kind === "supply" || ev.kind === "withdraw") {
      // The sweep's principal rows: the act alone.
      const sAct = ev.supplyAfter != null ? ev.supplyAfter - supply : ev.assetsDelta;
      if (sAct > 0) add(MO.supplied, sAct);
      else add(MO.withdrawn, -sAct);
      supplyAfter = supply + sAct;
    }
    out.push({
      ev,
      price,
      ownPrice: own,
      ...(near ? { near: near.day } : {}),
      legs,
      coll: collAfter,
      debt: debtAfter,
      supply: supplyAfter,
    });
    coll = collAfter;
    debt = debtAfter;
    supply = supplyAfter;
  }
  return out;
}

/** The roles a replay shows: a borrower where any row moved collateral or
 *  debt, a lender where any moved the supply. */
export function morphoRoles(replayed: MorphoReplayed[]): MorphoRoles {
  let borrower = false;
  let lender = false;
  let settled = false;
  for (const r of replayed)
    for (const l of r.legs) {
      if (SUPPLY_KEYS.has(l.bucket)) lender = true;
      else borrower = true;
      if (SETTLE_KEYS.has(l.bucket)) settled = true;
    }
  if (!borrower && !lender) borrower = true;
  return settled ? { borrower, lender, settled } : { borrower, lender };
}

/** The rate (a fraction a year) a balance grew at between two rows: the
 *  later row's interest over the earlier row's balance and the time. */
function rateBetween(interest: number, balance: number, dt: number): number {
  return balance > DUST && dt > 0 ? interest / balance / (dt / ONE_YEAR_S) : 0;
}

/** What the page's live read states now, where it has one. */
export interface MorphoLive {
  /** The market oracle now, loan token per collateral token. */
  price: number | null;
  /** The position's balances now. A side the last event left something on and
   *  this has no figure for is drawn as estimated (`estimatedNow`). */
  coll: number | null;
  debt: number | null;
  supply: number | null;
  /** The market's rates now, fractions a year. */
  borrowApr?: number | null;
  supplyApr?: number | null;
}

/** The daily store's closes, and how many past days with a collateral flow it
 *  has none for (`morphoUnstoredDays`). */
export interface MorphoCloses {
  prices: readonly MorphoClosePrice[];
  unstored: number;
}

export interface MorphoFlowOptions {
  loanSymbol: string;
  collSymbol: string;
  /** The tokens' addresses, for the icons: a Pendle PT collateral's mark is
   *  read through its address. */
  loanAddress?: string | null;
  collAddress?: string | null;
  lltv: number;
  /** Unix seconds now; the page's clock. */
  now: number;
  live: MorphoLive | null;
  /** The daily store's price at each day's close, where the page read them and
   *  the store has the market's oracle; unset, each day is priced at the block
   *  of its last event. */
  closes?: MorphoCloses | null;
  /** The days the page did not ask the oracle about, and those whose read
   *  failed. */
  missed?: ReadonlyMap<number, MorphoDayMiss>;
  /** No past row's price stands for today's (Morpho on Ethereum, Lido Lend). */
  nearOnly?: boolean;
}

/** The replay with the rates between rows, for the timeline, the cards and
 *  the tests. */
export interface MorphoFlowReplay {
  replayed: MorphoReplayed[];
  roles: MorphoRoles;
  /** Per row, the debt's and the supply's rate (fractions a year) from that
   *  row to the next, the last row's the market's rate now. */
  borrowRate: number[];
  supplyRate: number[];
  /** Grains per token: the model's figures are the loan token × this. */
  grain: number;
  scale: number;
}

export function morphoFlowReplay(events: MorphoFlowEvent[], o: MorphoFlowOptions): MorphoFlowReplay {
  const replayed = replayMorpho(events, o.lltv, { closes: o.closes?.prices });
  const roles = morphoRoles(replayed);
  const borrowRate: number[] = [];
  const supplyRate: number[] = [];
  for (let i = 0; i < replayed.length; i++) {
    const r = replayed[i];
    const next = replayed[i + 1];
    if (!next) {
      borrowRate.push(o.live?.borrowApr ?? (i > 0 ? borrowRate[i - 1] : 0));
      supplyRate.push(o.live?.supplyApr ?? (i > 0 ? supplyRate[i - 1] : 0));
      continue;
    }
    const dt = next.ev.ts - r.ev.ts;
    const accrued = next.legs.find((l) => l.bucket === MO.accrued)?.amount ?? 0;
    const earned =
      (next.legs.find((l) => l.bucket === MO.earned)?.amount ?? 0) -
      (next.legs.find((l) => l.bucket === MO.supplyLoss)?.amount ?? 0);
    // A gap with no time (two rows in one block) keeps the rate before it.
    borrowRate.push(dt > 0 ? rateBetween(accrued, r.debt, dt) : (borrowRate[i - 1] ?? 0));
    supplyRate.push(dt > 0 ? rateBetween(earned, r.supply, dt) : (supplyRate[i - 1] ?? 0));
  }
  // The scale: about five significant digits of the largest figure the bars
  // can reach, in the loan token.
  let peak = 0;
  let inColl = 0;
  let inDebt = 0;
  for (const r of replayed) {
    for (const l of r.legs) {
      const v = COLL_KEYS.has(l.bucket) ? l.amount * (r.price ?? 0) : l.amount;
      if (OUT_KEYS.has(l.bucket)) continue;
      if (COLL_KEYS.has(l.bucket) || SUPPLY_KEYS.has(l.bucket)) inColl += v;
      else inDebt += v;
    }
    peak = Math.max(peak, inColl, inDebt, r.coll * (r.price ?? 0) + r.supply, r.debt);
  }
  const scale = unitScaleFor(peak);
  return { replayed, roles, borrowRate, supplyRate, grain: 10 ** scale, scale };
}

/** The growth factor of a balance `dt` seconds after its row, at `rate`. */
const grow = (rate: number, dt: number) => 1 + rate * (Math.max(0, dt) / ONE_YEAR_S);

const COLL = "coll";
const SUPPLY = "supply";
const DEBT = "debt";

/** Why a row's price is not its day's: the day it is from, or that it has none. */
const unpricedWhy = (symbol: string, r: MorphoReplayed, missed?: ReadonlyMap<number, MorphoDayMiss>): string => {
  const utc = Math.floor(r.ev.ts / DAY_S);
  const day = formatDate(utc * DAY_S);
  const miss = missed?.get(utc);
  return r.near != null
    ? `The ${symbol} moved on ${day} is priced at the oracle's price of ${formatDate(r.near * DAY_S)}, the nearest: ${miss === "unasked" ? "the page did not ask for that day's" : miss === "unread" ? "the oracle was not read on that day" : "that day has none"}.`
    : miss === "unasked"
      ? `The ${symbol} moved on ${day} has no figure: the page did not ask for that day's price, and read none within ${NEAR_DAYS} days of it.`
      : `The ${symbol} moved on ${day} has no figure: the oracle ${miss === "unread" ? "was not read" : "has no price"} within ${NEAR_DAYS} days of it.`;
};

/** A collateral leg at its row's price; with none it has no figure. */
const collLeg = (r: MorphoReplayed, l: { bucket: string; amount: number }, symbol: string, grain: number): FlowLeg =>
  r.price != null
    ? { bucket: l.bucket, usd: l.amount * r.price * grain, symbol }
    : { bucket: l.bucket, usd: null, price: null, amount: l.amount, symbol };

/** The replayed rows as the timeline's events: each one's legs, balances and
 *  prices in the model's figures. */
function flowRows(rp: MorphoFlowReplay, o: MorphoFlowOptions): FlowEvent[] {
  const { replayed, roles, grain: G } = rp;
  return replayed.map((r) => {
    const moved = { coll: false, debt: false };
    for (const l of r.legs) {
      if (ACCRUAL_KEYS.has(l.bucket)) continue;
      if (COLL_KEYS.has(l.bucket) || SUPPLY_KEYS.has(l.bucket)) moved.coll = true;
      else moved.debt = true;
    }
    const balances: FlowEvent["balances"] = [];
    const prices: FlowEvent["prices"] = [];
    if (roles.borrower) {
      balances.push({ asset: COLL, symbol: o.collSymbol, side: "collateral", amount: Math.max(0, r.coll) });
      balances.push({ asset: DEBT, symbol: o.loanSymbol, side: "debt", amount: Math.max(0, r.debt) });
      if (r.ownPrice && r.price) prices.push({ asset: COLL, usd: r.price * G });
      prices.push({ asset: DEBT, usd: G });
    }
    // A row whose day has no oracle price takes the nearest, or has none.
    const unsure: FlowUnsure[] =
      roles.borrower && !r.ownPrice && (r.coll > DUST || r.legs.some((l) => COLL_KEYS.has(l.bucket)))
        ? [
            {
              side: "collateral" as const,
              why: unpricedWhy(o.collSymbol, r, o.missed),
              held: true,
            },
          ]
        : [];
    // What the liquidator repaid is worked out from the price.
    if (r.price == null && r.ev.kind === "liquidation" && r.coll <= DUST && r.debt <= DUST)
      unsure.push({
        side: "debt",
        why: `a liquidation left no collateral, and with no price of ${o.collSymbol} any bad debt is counted as repaid by its liquidator.`,
      });
    if (r.ev.carriedRate) {
      const { ts } = r.ev.carriedRate;
      unsure.push({
        side: "collateral",
        why: `The vault's rate was not stored for its shares moved on ${formatDate(r.ev.ts)}${ts != null ? `, so they are valued at the rate of ${formatDate(ts)}` : ""}.`,
        held: true,
        untilNext: true,
      });
    }
    if (roles.lender) {
      balances.push({ asset: SUPPLY, symbol: o.loanSymbol, side: "collateral", amount: Math.max(0, r.supply) });
      prices.push({ asset: SUPPLY, usd: G });
    }
    return {
      ...(unsure.length ? { unsure } : {}),
      id: r.ev.id,
      ts: r.ev.ts,
      block: r.ev.block,
      tick:
        r.ev.kind === "liquidation"
          ? "liquidation"
          : moved.coll && moved.debt
            ? "both"
            : moved.debt
              ? "debt"
              : "collateral",
      legs: r.legs.map((l) =>
        COLL_KEYS.has(l.bucket)
          ? collLeg(r, l, o.collSymbol, G)
          : { bucket: l.bucket, usd: l.amount * G, symbol: o.loanSymbol },
      ),
      tx: r.ev.tx,
      countsTx: r.ev.kind !== "liquidation",
      ...(r.ev.kind !== "liquidation" && r.ev.byOther ? { byOther: true } : {}),
      balances,
      prices,
    };
  });
}

/** The days the events in `only` fall on and the side each moved: the strip's
 *  marks under a filter. A row's legs are its difference from the row before,
 *  so the whole history is replayed and then cut. Its values are not read. */
export function morphoFlowMarks(
  rp: MorphoFlowReplay,
  o: MorphoFlowOptions,
  only: ReadonlySet<string>,
): FlowTimeline | null {
  const left = flowRows(rp, o).filter((r) => only.has(r.id));
  if (left.length === 0) return null;
  const buckets = morphoFlowBuckets(rp.roles);
  return {
    buckets,
    days: daysFromEvents(
      buckets.map((b) => b.key),
      left,
    ),
    live: { collateralUsd: 0, debtUsd: 0 },
    totalEvents: left.length,
  };
}

/** What a repayment in full can leave of a debt: Morpho rounds it up a base
 *  unit against the borrower. */
const DEBT_DUST = 2e-6;

/** Whether the position holds anything after a row. */
const holds = (r: MorphoReplayed): boolean => r.coll > DUST || r.debt > DEBT_DUST || r.supply > DUST;

/** The position's lives, from the balances its rows state. A life ends when
 *  the position empties, however soon it is opened again (rails-ops
 *  reference/events-and-liquidations-across-protocols.md). */
const livesOf = (replayed: MorphoReplayed[]): AccountLifeRows[] =>
  accountLifeRows(
    replayed.map((r) => ({
      timestamp: r.ev.ts,
      holds: holds(r),
    })),
    0,
  );

/** What the overview says of the time the position was last open. */
export interface MorphoLastLife extends AccountLife {
  /** The most held and owed at its events; `peakDebt` is null where a row's
   *  debt is not known. */
  peakCollateral: number;
  peakDebt: number | null;
  seizures: number;
  /** The last of them (unix seconds); null with none. */
  seizedAt: number | null;
  /** The seizures before it opened, the last one's time (unix seconds); null
   *  with none. */
  before: { seizures: number; last: number } | null;
  /** The position was open before this life. */
  reopened: boolean;
}

/** The position's last life; null with no rows. `events` must be the whole
 *  history. */
export function morphoLastLife(events: MorphoFlowEvent[]): MorphoLastLife | null {
  const replayed = replayMorpho(events, 1);
  const lives = livesOf(replayed);
  const life = lives[lives.length - 1];
  if (!life) return null;
  // Cut by row: a block can hold one life's end and the next one's start. A
  // row that leaves an empty position empty belongs to no life.
  const rows = replayed.slice(life.first, life.last + 1);
  const seizures = (rs: MorphoReplayed[]) => rs.filter((r) => r.ev.kind === "liquidation");
  const seized = seizures(rows);
  const before = seizures(replayed.slice(0, life.first));
  const top = (vs: number[]) => vs.reduce((a, b) => Math.max(a, b), 0);
  return {
    from: life.from,
    to: life.to,
    peakCollateral: top(rows.map((r) => r.coll)),
    peakDebt: rows.some((r) => r.ev.debtAfter == null)
      ? null
      : top(rows.flatMap((r) => [r.debt, r.ev.debtBefore ?? 0])),
    seizures: seized.length,
    seizedAt: seized.at(-1)?.ev.ts ?? null,
    before: before.length > 0 ? { seizures: before.length, last: before[before.length - 1].ev.ts } : null,
    reopened: lives.length > 1,
  };
}

/** The position's rows as the Lifetime flows panel's timeline, in the loan
 *  token. Null with no rows. */
export function morphoFlowTimeline(events: MorphoFlowEvent[], o: MorphoFlowOptions): FlowTimeline | null {
  if (events.length === 0) return null;
  const rp = morphoFlowReplay(events, o);
  const { replayed, roles, grain: G, scale } = rp;
  const buckets = morphoFlowBuckets(roles);
  const flowEvents = flowRows(rp, o);
  const days: FlowDayRow[] = daysFromEvents(
    buckets.map((b) => b.key),
    flowEvents,
  );

  const today = Math.floor(o.now / DAY_S);
  const last = replayed[replayed.length - 1];
  const open = holds(last);
  const livePrice = o.live?.price != null && o.live.price > 0 ? o.live.price : null;
  const firstDay = Math.floor(replayed[0].ev.ts / DAY_S);
  const endDay = open ? Math.max(today, Math.floor(last.ev.ts / DAY_S) + 1) : Math.floor(last.ev.ts / DAY_S) + 1;

  // Now: the live read where the page has one, else the last row grown at
  // the market's rate.
  const sinceLast = o.now - last.ev.ts;
  const nowColl = open ? (o.live?.coll ?? last.coll) : 0;
  const nowDebt = open ? (o.live?.debt ?? last.debt * grow(rp.borrowRate[replayed.length - 1], sinceLast)) : 0;
  const nowSupply = open ? (o.live?.supply ?? last.supply * grow(rp.supplyRate[replayed.length - 1], sinceLast)) : 0;

  // The collateral's oracle price on each day a row priced it, and today's.
  // With the store's closes, every day of the life has its own.
  const closes = o.closes?.prices.length ? o.closes : null;
  const past = pastPrices(events, closes?.prices);
  // With no live price, today's is the nearest close's or row's; without the
  // store it has none (`nearOnly`), else the last row's.
  const nearNow = livePrice == null && open && closes ? (nearestRead(past, o.now).read ?? null) : null;
  const pricedNow = livePrice ?? (closes ? (nearNow?.price ?? null) : o.nearOnly ? null : last.price);
  const collObs = new Map<number, DayObs>();
  const observe = (d: number, usd: number, block?: number | null) =>
    collObs.set(d, block != null ? [d, usd, block] : [d, usd]);
  const closed = new Set<number>();
  for (const [d, price, block] of closes?.prices ?? []) {
    if (d < firstDay || d > endDay) continue;
    closed.add(d);
    observe(d, price * G, block);
  }
  for (const r of replayed) {
    const d = Math.floor(r.ev.ts / DAY_S);
    if (r.ownPrice && r.price && !closed.has(d)) observe(d, r.price * G);
  }
  // A day with none of its own takes the nearest within 7 days, else it is a
  // gap: with the store every day, without it the days with events.
  const stands: PriceStands = [];
  const lastEventDay = Math.floor(last.ev.ts / DAY_S);
  const priceDays = closes
    ? Array.from({ length: (open ? today : lastEventDay) - firstDay + 1 }, (_, i) => firstDay + i)
    : [...new Set(replayed.map((r) => Math.floor(r.ev.ts / DAY_S)))];
  for (const d of priceDays) {
    if (collObs.has(d) || (d === today && livePrice != null)) continue;
    const near = nearestRead(past, Math.min((d + 1) * DAY_S - 1, o.now)).read;
    observe(d, near ? near.price * G : Number.NaN, near?.block);
    stands.push([d, near?.day ?? null]);
  }
  if (pricedNow == null && open && !collObs.has(today)) {
    observe(today, Number.NaN);
    stands.push([today, null]);
  }
  if (livePrice != null && open) observe(today, livePrice * G);
  // The debt's and the supply's price each day: a grain a token, grown at the
  // rate since the last row to the day's end; today's meets the live read.
  const debtObs: [number, number][] = [];
  const supplyObs: [number, number][] = [];
  let ei = 0;
  for (let d = firstDay; d <= endDay; d++) {
    const end = Math.min((d + 1) * DAY_S, o.now);
    while (ei + 1 < replayed.length && replayed[ei + 1].ev.ts <= end) ei++;
    const r = replayed[ei];
    const before = r.ev.ts > end;
    const isNow = d === today && open && ei === replayed.length - 1;
    debtObs.push([
      d,
      before ? G : isNow && r.debt > DUST ? (nowDebt / r.debt) * G : grow(rp.borrowRate[ei], end - r.ev.ts) * G,
    ]);
    supplyObs.push([
      d,
      before ? G : isNow && r.supply > DUST ? (nowSupply / r.supply) * G : grow(rp.supplyRate[ei], end - r.ev.ts) * G,
    ]);
  }

  const assets: NonNullable<FlowTimeline["live"]["assets"]> = [];
  if (open) {
    if (roles.borrower && nowColl > DUST)
      assets.push({
        side: "collateral",
        symbol: o.collSymbol,
        amount: nowColl,
        usd: nowColl * (pricedNow ?? 0) * G,
        ...(pricedNow == null ? { unpriced: true as const } : {}),
      });
    if (roles.lender && nowSupply > DUST)
      assets.push({ side: "collateral", symbol: o.loanSymbol, amount: nowSupply, usd: nowSupply * G });
    if (roles.borrower && nowDebt > DUST)
      assets.push({ side: "debt", symbol: o.loanSymbol, amount: nowDebt, usd: nowDebt * G });
  }

  const dailyPrices: Record<string, DayObs[]> = {};
  if (roles.borrower) {
    dailyPrices[COLL] = [...collObs.values()].sort((a, b) => a[0] - b[0]);
    dailyPrices[DEBT] = debtObs;
  }
  if (roles.lender) dailyPrices[SUPPLY] = supplyObs;

  return {
    unit: { symbol: o.loanSymbol, scale },
    buckets,
    days,
    live: {
      collateralUsd: open
        ? ((roles.borrower ? nowColl * (pricedNow ?? 0) : 0) + (roles.lender ? nowSupply : 0)) * G
        : 0,
      debtUsd: open && roles.borrower ? nowDebt * G : 0,
      assets,
      ...(nearNow && nowColl > DUST
        ? {
            unsure: [
              {
                side: "collateral" as const,
                why: `${o.collSymbol} is valued at the oracle's price of ${formatDate(nearNow.day * DAY_S)}: its current price was not read.`,
              },
            ],
          }
        : {}),
    },
    ...estimatedNow(open, [last.coll, o.live?.coll], [last.debt, o.live?.debt], [last.supply, o.live?.supply]),
    todayPrices: {
      ...(roles.borrower ? { ...(pricedNow != null ? { [COLL]: pricedNow * G } : {}), [DEBT]: G } : {}),
      ...(roles.lender ? { [SUPPLY]: G } : {}),
    },
    dailyPrices,
    ...(roles.borrower && stands.length > 0 ? { priceStands: { [COLL]: stands } } : {}),
    seriesCarry: true,
    ...(roles.borrower
      ? {
          priceSource: closes
            ? "the market oracle at each day's close"
            : "the market oracle at the block of each day's last event",
          priceMarks: { [COLL]: { help: morphoPriceHelp(o.loanSymbol, closes != null) } },
          carriedWhy: {
            [COLL]: closes
              ? `no price is stored for this market's oracle on this day, so it takes the nearest within ${NEAR_DAYS} days.`
              : "no daily oracle price is recorded for this market, so a day between events keeps the price of the last day with events.",
          },
        }
      : {}),
    today: open ? today : endDay,
    labels: {
      collateral: roles.borrower ? (roles.lender ? "Collateral and supply" : "Collateral") : "Supplied",
      debt: "Debt",
    },
    words: morphoFlowWords(o.loanSymbol, o.collSymbol, roles, closes),
    ...(o.loanAddress || o.collAddress
      ? {
          addresses: {
            ...(o.loanAddress ? { [o.loanSymbol]: o.loanAddress } : {}),
            ...(o.collAddress && roles.borrower ? { [o.collSymbol]: o.collAddress } : {}),
          },
        }
      : {}),
  };
}

/** The panel's words for a Morpho position: everything in the loan token. */
export function morphoFlowWords(
  loanSymbol: string,
  collSymbol: string,
  roles: MorphoRoles,
  closes: MorphoCloses | null = null,
): NonNullable<FlowTimeline["words"]> {
  const collRest = roles.borrower
    ? roles.lender
      ? "Market move and interest since the last event"
      : "Market move"
    : "Interest since the last event";
  const collNote = roles.borrower
    ? roles.lender
      ? `the change in ${collSymbol}'s oracle price since each collateral flow, and the interest the supply earned since the last event`
      : `the change in ${collSymbol}'s oracle price, in ${loanSymbol}, since each flow`
    : "the interest the supply earned at the market's rate since the position's last event";
  const supplyBasis = `the ${loanSymbol} supplied after the last event by then, grown at the rate the market paid until its next event (after the last, its supply rate now).`;
  const collBasis = `the ${collSymbol} held after the last event by then, at the market oracle's price ${closes ? `at the day's close (a day with none takes the nearest within ${NEAR_DAYS} days)` : "on the latest day that priced it"}, in ${loanSymbol}.`;
  return {
    held: "Still supplied",
    throughput: closes
      ? `each at the market oracle's price at its day's close (${closes.unstored > 0 ? "today's, and one on a day with no stored price," : "today's"} at the block of the day's last event, a liquidation at the price it ran on, where that is known)`
      : "each at the market oracle's price at the block of its day's last event (a liquidation at the price it ran on, where that is known)",
    throughputFormula: "Σ amount × price",
    restBySide: {
      collateral: collRest,
      ...(roles.borrower ? { debt: "Interest since the last event" } : {}),
    },
    restNote: {
      collateral: collNote,
      debt: "the interest built up on the debt at the market's rate since the position's last event",
    },
    basis: {
      collateral: roles.borrower
        ? `Every figure is in ${loanSymbol}, the market's loan asset; each ${collSymbol} flow is converted at the market oracle's price on its day.`
        : `Every figure is in ${loanSymbol}, the market's loan asset.`,
      debt: `Every figure is in ${loanSymbol}, the market's loan asset.`,
    },
    heldBasis: {
      collateral: roles.borrower ? (roles.lender ? `${collBasis} With it, ${supplyBasis}` : collBasis) : supplyBasis,
      debt: `the ${loanSymbol} owed after the last event by then, grown at the rate the market charged until its next event (after the last, its borrow rate now).`,
    },
    linePrices: roles.borrower
      ? `in ${loanSymbol}, with the collateral at the oracle price ${closes ? "at each day's close" : "of its latest priced day"} and the debt${roles.lender ? " and the supply" : ""} grown at the market's rate since the last event`
      : `in ${loanSymbol}, with the supply grown at the market's rate since the last event`,
    moment: {
      face: roles.borrower ? ["debt"] : ["collateral"],
      noPrice: {
        collateral: `No oracle price is recorded for this day, so the ${collSymbol} is stated in tokens.`,
      },
      notes: [],
    },
  };
}

/** The rows as the event cards' sums read them (lib/shared/flow-focus.ts):
 *  each row's legs in the model's figures (the loan token in grains) and in
 *  tokens, ascending, the legs the day rows add up. Each side's figure just
 *  before and once the row's transaction had run is the transaction's last
 *  row's balance at that row's price, less the transaction's acts. */
export function morphoFocusEvents(rp: MorphoFlowReplay, loanSymbol: string, collSymbol: string): FocusEvent[] {
  const { replayed, roles, grain: G } = rp;
  const byTx = new Map<string, MorphoReplayed[]>();
  for (const r of replayed) {
    const k = r.ev.tx ?? r.ev.id;
    const list = byTx.get(k);
    if (list) list.push(r);
    else byTx.set(k, [r]);
  }
  // The side the collateral cell states in tokens: the borrower's collateral,
  // or a lender's supply.
  const collIsSupply = !roles.borrower;
  return replayed.map((r, i) => {
    const tx = byTx.get(r.ev.tx ?? r.ev.id) ?? [r];
    const lastOf = tx[tx.length - 1];
    let collMove = 0;
    let debtMove = 0;
    for (const t of tx)
      for (const l of t.legs) {
        if (ACCRUAL_KEYS.has(l.bucket)) continue;
        const sign = OUT_KEYS.has(l.bucket) ? -1 : 1;
        if (collIsSupply ? SUPPLY_KEYS.has(l.bucket) : COLL_KEYS.has(l.bucket)) collMove += sign * l.amount;
        else if (!COLL_KEYS.has(l.bucket) && !SUPPLY_KEYS.has(l.bucket)) debtMove += sign * l.amount;
      }
    const collHeld = Math.max(0, collIsSupply ? lastOf.supply : lastOf.coll);
    const collPrice = collIsSupply ? G : (lastOf.price ?? Number.NaN) * G;
    const debtHeld = Math.max(0, lastOf.debt);
    const rate = roles.borrower ? rp.borrowRate[i] : rp.supplyRate[i];
    return {
      id: r.ev.id,
      ts: r.ev.ts,
      ...(r.ev.tx ? { tx: r.ev.tx } : {}),
      legs: r.legs.map((l) =>
        COLL_KEYS.has(l.bucket)
          ? { ...collLeg(r, l, collSymbol, G), amount: l.amount }
          : {
              bucket: l.bucket,
              usd: l.amount * G,
              amount: l.amount,
              symbol: loanSymbol,
              ...(ACCRUAL_KEYS.has(l.bucket) ? { accrual: true } : {}),
            },
      ),
      sides: {
        collateral: {
          before: Math.max(0, collHeld - collMove) * collPrice,
          after: collHeld * collPrice,
          amount: collMove,
          symbol: collIsSupply ? loanSymbol : collSymbol,
          held: collHeld,
        },
        debt: {
          before: Math.max(0, debtHeld - debtMove) * G,
          after: debtHeld * G,
          amount: debtMove,
          symbol: loanSymbol,
          held: debtHeld,
        },
      },
      rate: rate * 100,
    };
  });
}

/** How many collateral flows were valued at another day's oracle price
 *  (`near`), and how many have no price near them (`none`). */
export function morphoUnpriced(
  rp: MorphoFlowReplay,
  missed?: ReadonlyMap<number, MorphoDayMiss>,
): { near: number; none: number; notAsked: number } {
  const rows = rp.replayed.filter((r) => !r.ownPrice && r.legs.some((l) => COLL_KEYS.has(l.bucket)));
  const none = rows.filter((r) => r.price == null).length;
  const notAsked = rows.filter((r) => missed?.get(Math.floor(r.ev.ts / DAY_S)) === "unasked").length;
  return { near: rows.length - none, none, notAsked };
}
