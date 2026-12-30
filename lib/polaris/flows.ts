// Lifetime flows for a Polaris CDP (Sepolia testnet): the CDP's CDPUpdated
// rows replayed into the day rows the Lifetime flows panel reads
// (lib/shared/flows-timeline.ts; rails-ops reference/lifetime-flows-scrubber.md,
// "Polaris").
// ----------------------------------------------------------------------------
// Units. A testnet token has no market price, so the panel is drawn in the
// market's stablecoin (USDp or GOLDp, `FlowTimeline.unit`): the debt at its
// face, and each pETH flow converted at the market's own price feed at the
// row's block (`priceAtBlock.pethInDebt`, the oracle-at-block lane), the price
// the protocol holds the debt against. A row with none stored takes the nearest
// within 7 days (lib/shared/near-price.ts), else it has no figure.
//
// Legs. Every CDPUpdated states the resulting collateral and debt and every
// leg that produced them, and the identity is exact (rails-ops
// TO-DO-polaris-scoping.md §4.2):
//
//     newColl = collBefore + collChange + mintRedeemCollGain + bcTokenGain
//     newDebt = debtBefore + debtChange + accruedInterest + mintRedeemDebtGain
//               − stableGain + stablesMintedToEnsureZeroDebt
//
// so each leg is a line of its own and the replay meets every row's balances.
// The holder's act is `collChange` / `debtChange` (a liquidation's are the
// seizure and the debt cleared); the rest built up since the CDP's last touch
// and is written in at this one: interest, stability gains, reward pETH, the
// PSM's net shares, and the stablecoin minted to the holder where the shares
// took the debt below zero.
//
// Redistribution (none on Sepolia by 2 Oct 2026). A liquidation's part the
// pool does not absorb (`_collRedistributed`, `_debtRedistributed`) takes
// separate lines on the liquidated CDP; what a receiving CDP's touch states
// past its legs is its Redistribution gains and Redistributed debt.
//
// Between rows. Interest, the PSM's shares, stability gains and reward pETH
// build up between touches and are written in at the next one. Each side's
// figure runs in a straight line from what a row stated to what the next row
// stated before its holder's act (its after less `collChange` / `debtChange`:
// the accrued legs it wrote in); after the last row, to the live read's
// entire collateral and debt. That line is the side's index (`FlowIndexes`,
// basis `polaris-rows`), so the bars' totals, the line and the state card
// state one figure; the legs still land on the row that wrote them in, and
// the balancing items hold what built up between. The collateral is valued
// on each completed day at the daily price store's pETH price for the market
// (`polaris:<market>`, the feed's previewPrice() at the day's block), each
// event day at its row's price, and today at the feed's live price (the
// card's).
//
// Pure: tested offline in scripts/verify/verify-polaris-flows.ts.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { POLARIS_MARKET_CONFIG, POLARIS_MARKETS } from "@/lib/polaris/asset-catalog";
import type {
  FlowBucket,
  FlowDayRow,
  FlowEvent,
  FlowIndexes,
  FlowLeg,
  FlowTimeline,
} from "@/lib/shared/flows-timeline";
import { daysFromEvents, estimatedNow, unitScaleFor } from "@/lib/shared/flows-timeline";
import type { FocusEvent } from "@/lib/shared/flow-focus";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isPolarisEvent } from "@/lib/shared/types/event-shape";
import type { PolarisChainResponse } from "@/lib/api/fetch-polaris-position";
import { formatDate } from "@/lib/date";
import { NEAR_DAYS, nearestRead, type DatedRead } from "@/lib/shared/near-price";
import { tokenSums, tokensNow, type FlowSums, type TokensNow } from "@/lib/shared/flow-sums";
import { levelByDay, type PriceMarks, type PriceStands } from "@/lib/shared/price-series";
import { POLARIS_MCR_PCT } from "@/lib/polaris/cr-at-event";

const DAY_S = 86_400;
const ONE_YEAR_S = 31_557_600;
const WAD = BigInt("1000000000000000000");
const ZERO = BigInt(0);

/** Bucket keys. */
export const PF = {
  deposited: "pl-deposited",
  reward: "pl-reward",
  psmCollIn: "pl-psm-coll-in",
  withdrawn: "pl-withdrawn",
  psmCollOut: "pl-psm-coll-out",
  collLiquidated: "pl-coll-liquidated",
  collRedistOut: "pl-coll-redist-out",
  collRedistIn: "pl-coll-redist-in",
  surplus: "pl-surplus",
  borrowed: "pl-borrowed",
  interest: "pl-interest",
  psmDebtIn: "pl-psm-debt-in",
  settled: "pl-settled",
  repaid: "pl-repaid",
  stability: "pl-stability",
  psmDebtOut: "pl-psm-debt-out",
  debtLiquidated: "pl-debt-liquidated",
  debtRedistOut: "pl-debt-redist-out",
  debtRedistIn: "pl-debt-redist-in",
} as const;

export const PL_COLL_KEYS = new Set<string>([
  PF.deposited,
  PF.reward,
  PF.psmCollIn,
  PF.withdrawn,
  PF.psmCollOut,
  PF.collLiquidated,
  PF.collRedistOut,
  PF.collRedistIn,
  PF.surplus,
]);
export const PL_OUT_KEYS = new Set<string>([
  PF.withdrawn,
  PF.psmCollOut,
  PF.collLiquidated,
  PF.collRedistOut,
  PF.surplus,
  PF.repaid,
  PF.stability,
  PF.psmDebtOut,
  PF.debtLiquidated,
  PF.debtRedistOut,
]);
/** The legs that built up since the CDP's last touch and were written in at
 *  this one: not the event's act. */
export const PL_ACCRUAL_KEYS = new Set<string>([
  PF.reward,
  PF.psmCollIn,
  PF.psmCollOut,
  PF.interest,
  PF.psmDebtIn,
  PF.settled,
  PF.stability,
  PF.psmDebtOut,
  PF.collRedistIn,
  PF.debtRedistIn,
]);

/** Every bucket, in drawing order: each side's in-lines, then its out-lines.
 *  No two lines of a side share a fill. */
const ALL_BUCKETS: FlowBucket[] = [
  { key: PF.deposited, label: "Deposited", event: "Deposit", side: "collateral", dir: "in" },
  // pETH yield to minters, paid by the debt: the collateral's earned part.
  { key: PF.reward, label: "Reward pETH", event: "", builds: true, side: "collateral", dir: "in", hatch: "dashes" },
  {
    key: PF.psmCollIn,
    label: "Net PSM shares added",
    totalWith: "net PSM shares",
    event: "",
    side: "collateral",
    dir: "in",
    hatch: "checker",
    link: "polaris-psm-added",
  },
  // Another CDP's liquidation passed on to this one (none on Sepolia by 2 Oct 2026).
  {
    key: PF.collRedistIn,
    label: "Redistribution gains",
    event: "Redistribution",
    side: "collateral",
    dir: "in",
    hatch: "grid",
    link: "polaris-redistribution",
  },
  { key: PF.withdrawn, label: "Withdrawn", event: "Withdraw", side: "collateral", dir: "out" },
  {
    key: PF.psmCollOut,
    label: "Net PSM shares taken",
    ledgerLabel: "Net PSM shares taken",
    event: "",
    side: "collateral",
    dir: "out",
    tone: "redemption",
    hatch: "cross",
    link: "polaris-psm-taken",
  },
  {
    key: PF.collLiquidated,
    label: "Liquidated",
    event: "Liquidation",
    side: "collateral",
    dir: "out",
    tone: "liquidation",
    hatch: "forward",
    link: "liquidation",
  },
  // A liquidation's part the pool did not absorb, passed on to the other CDPs.
  {
    key: PF.collRedistOut,
    label: "Redistributed to other positions",
    event: "Liquidation",
    side: "collateral",
    dir: "out",
    tone: "liquidation",
    hatch: "cross",
    link: "liquidation",
  },
  { key: PF.surplus, label: "Surplus", event: "Liquidation", side: "collateral", dir: "out", hatch: "dots" },
  { key: PF.borrowed, label: "Borrowed", event: "Borrow", side: "debt", dir: "in" },
  { key: PF.interest, label: "Interest", event: "", builds: true, side: "debt", dir: "in", hatch: "dashes" },
  {
    key: PF.psmDebtIn,
    label: "Net PSM shares added",
    totalWith: "net PSM shares",
    event: "",
    side: "debt",
    dir: "in",
    hatch: "checker",
    link: "polaris-psm-added",
  },
  {
    key: PF.settled,
    label: "Minted to the holder",
    event: "",
    side: "debt",
    dir: "in",
    hatch: "grid",
    totalWith: "stablecoin minted to the holder",
  },
  {
    key: PF.debtRedistIn,
    label: "Redistributed debt",
    event: "Redistribution",
    side: "debt",
    dir: "in",
    hatch: "dots",
    link: "polaris-redistribution",
  },
  { key: PF.repaid, label: "Repaid", event: "Repay", side: "debt", dir: "out" },
  // Vertical lines, as Frankencoin's Reserve share returned: the debt's
  // dashes are Interest's.
  { key: PF.stability, label: "Stability gains", event: "", builds: true, side: "debt", dir: "out", hatch: "vertical" },
  {
    key: PF.psmDebtOut,
    label: "Net PSM shares cleared",
    ledgerLabel: "Net PSM shares cleared",
    event: "",
    side: "debt",
    dir: "out",
    tone: "redemption",
    hatch: "cross",
    link: "polaris-psm-taken",
  },
  {
    key: PF.debtLiquidated,
    label: "Liquidated",
    event: "Liquidation",
    side: "debt",
    dir: "out",
    tone: "liquidation",
    hatch: "forward",
    link: "liquidation",
  },
  {
    key: PF.debtRedistOut,
    label: "Redistributed to other positions",
    event: "Liquidation",
    side: "debt",
    dir: "out",
    tone: "liquidation",
    hatch: "cross",
    link: "liquidation",
  },
];

/** The buckets a CDP fills, in drawing order: deposited and borrowed always,
 *  the rest where a leg or a pending leg fills them. */
export function polarisFlowBuckets(filled: Set<string>): FlowBucket[] {
  return ALL_BUCKETS.filter((b) => b.key === PF.deposited || b.key === PF.borrowed || filled.has(b.key));
}

/** One CDPUpdated row, its legs in wei. */
export interface PolarisFlowRow {
  id: string;
  /** Unix seconds. */
  ts: number;
  block: number;
  logIndex: number;
  tx?: string;
  kind: "owner" | "liquidation";
  /** A touch another account sent: its sender is not the CDP's holder at the
   *  event (`polarisSentByOther`, as the card judges it). */
  byOther?: boolean;
  collChange: bigint;
  debtChange: bigint;
  mintRedeemCollGain: bigint;
  mintRedeemDebtGain: bigint;
  accruedInterest: bigint;
  stableGain: bigint;
  settled: bigint;
  bcTokenGain: bigint;
  collBefore: bigint;
  debtBefore: bigint;
  newColl: bigint;
  newDebt: bigint;
  /** A liquidation's collateral left for the owner to claim. */
  surplus: bigint;
  /** A liquidation's collateral and debt passed on to the other CDPs
   *  (`_collRedistributed`, `_debtRedistributed`). */
  redistColl: bigint;
  redistDebt: bigint;
  /** pETH in the market's stablecoin at the row's block, where the lane
   *  priced it. */
  price: number | null;
}

/** A wei integer string, else the 18dp decimal string, as a bigint. */
function wei(raw: string | undefined, human: string | undefined): bigint {
  if (raw != null && /^-?\d+$/.test(raw)) return BigInt(raw);
  if (human == null || human === "") return ZERO;
  const neg = human.startsWith("-");
  const [i, f = ""] = (neg ? human.slice(1) : human).split(".");
  const v = BigInt(i || "0") * WAD + BigInt((f + "0".repeat(18)).slice(0, 18) || "0");
  return neg ? -v : v;
}

/** Wei as token units. */
export const units = (v: bigint): number => Number(v) / 1e18;

function logIndexOf(id: string): number {
  const n = Number(id.split(/[:_]/).pop());
  return Number.isFinite(n) ? n : 0;
}

const sentByOtherThan = (txFrom: string | undefined, holder: string | undefined): boolean =>
  !!holder && !!txFrom && txFrom.toLowerCase() !== holder.toLowerCase();

/** The CDP's rows that move it, ascending (a custody transfer moves nothing
 *  and is not a flow). */
export function polarisFlowRows(events: BaseActivityEvent[], holders?: ReadonlyMap<string, string>): PolarisFlowRow[] {
  const out: PolarisFlowRow[] = [];
  for (const e of events) {
    if (!isPolarisEvent(e)) continue;
    const c = e.context.data;
    if (c.eventType === "transfer" || c.newColl == null || c.newDebt == null) continue;
    const r = c.raw ?? {};
    const price = c.priceAtBlock?.pethInDebt;
    out.push({
      id: e.id,
      ts: e.timestamp,
      block: e.blockNumber,
      logIndex: logIndexOf(e.id),
      tx: e.txHash || undefined,
      kind: c.eventType === "liquidate" ? "liquidation" : "owner",
      // `polarisSentByOther`'s rule, which lives beside the prose (its
      // templates load from YAML, which this module's readers cannot import).
      byOther: c.eventType !== "liquidate" && sentByOtherThan(c.txFrom, holders?.get(e.id)),
      collChange: wei(r.collChange, c.collChange),
      debtChange: wei(r.debtChange, c.debtChange),
      mintRedeemCollGain: wei(r.mintRedeemCollGain, c.mintRedeemCollGain),
      mintRedeemDebtGain: wei(r.mintRedeemDebtGain, c.mintRedeemDebtGain),
      accruedInterest: wei(r.accruedInterest, c.accruedInterest),
      stableGain: wei(r.stableGain, c.stableGain),
      settled: wei(r.stablesMintedToEnsureZeroDebt, c.stablesMintedToEnsureZeroDebt),
      bcTokenGain: wei(r.bcTokenGain, c.bcTokenGain),
      collBefore: wei(r.collBefore, c.collBefore),
      debtBefore: wei(r.debtBefore, c.debtBefore),
      newColl: wei(r.newColl, c.newColl),
      newDebt: wei(r.newDebt, c.newDebt),
      surplus: c.eventType === "liquidate" ? wei(r.collSurplus, c.collSurplus) : ZERO,
      redistColl: c.eventType === "liquidate" ? wei(r.collRedistributed, c.collRedistributed) : ZERO,
      redistDebt: c.eventType === "liquidate" ? wei(r.debtRedistributed, c.debtRedistributed) : ZERO,
      price: price != null && price > 0 ? price : null,
    });
  }
  return out.sort((a, b) => a.block - b.block || a.logIndex - b.logIndex);
}

/** Where a row's collateral price came from: its block's feed; the nearest one
 *  within 7 days (another row's or a day's close in the daily store); today's
 *  live read, where that is the nearest; or none. */
export type PolarisPriceFrom = "row" | "nearest" | "today" | "none";

export interface PolarisReplayed {
  row: PolarisFlowRow;
  /** The row's legs, each positive: collateral in pETH, debt in the
   *  stablecoin. */
  legs: { bucket: string; amount: number }[];
  /** Balances after the row (the row's own `_newColl` / `_newDebt`). */
  coll: number;
  debt: number;
  /** pETH in the stablecoin, and where it came from; null with none within 7
   *  days. */
  price: number | null;
  priceFrom: PolarisPriceFrom;
  /** The day of a price that is not the block's. */
  near?: number;
  /** The yearly rate the debt grows at from this row to the next (the next
   *  row's interest over this row's debt and the time between), as a
   *  fraction; after the last row, the live read's. */
  rate: number;
}

/** The rows' replay. The legs of each row add, side by side, to its
 *  balances less the row before's (the identity above); `chained` is false
 *  where a row's stated before is not the row before's after. */
export interface PolarisReplay {
  replayed: PolarisReplayed[];
  /** Rows whose stated before is not the previous row's after. */
  unchained: string[];
  /** Rows whose legs do not reach their stated after. */
  unbalanced: string[];
  grain: number;
  scale: number;
}

/** What the page states now, where it has it: the CDP's entire figures and
 *  the pending legs from the live read (getCDPEntireColl / Debt and their
 *  parts), and the feed's price. */
export interface PolarisLive {
  /** pETH in the market's stablecoin now. */
  price: number | null;
  /** The live read's block, and its time (unix seconds). */
  block?: number;
  ts: number;
  open: boolean;
  entireColl: number;
  entireDebt: number;
  recordedDebt: number;
  accruedInterest: number;
  accruedStables: number;
  bcTokenGain: number;
  mintRedeemCollChange: number;
  mintRedeemDebtChange: number;
}

/** The live read as the replay reads it; null without one. */
export function polarisFlowLive(chain: PolarisChainResponse | null): PolarisLive | null {
  if (!chain || chain.chainStale) return null;
  return {
    price: chain.price?.pethInDebt != null && chain.price.pethInDebt > 0 ? chain.price.pethInDebt : null,
    block: chain.blockNumber,
    ts: chain.blockTimestamp,
    open: chain.isOpen,
    entireColl: chain.entireColl,
    entireDebt: chain.entireDebt,
    recordedDebt: chain.recordedDebt,
    accruedInterest: chain.accruedInterest,
    accruedStables: chain.accruedStables,
    bcTokenGain: chain.bcTokenGain,
    mintRedeemCollChange: chain.mintRedeemCollChange,
    mintRedeemDebtChange: chain.mintRedeemDebtChange,
  };
}

interface FeedRead extends DatedRead {
  day: number;
  price: number;
  from: "nearest" | "today";
}

/** Each price of the market's feed the page holds, oldest first: the rows' at
 *  their blocks, the daily store's closes and the live read's. */
function feedReads(
  rows: readonly PolarisReplayed[],
  live: PolarisLive | null,
  now: number,
  daily: [number, number][] | null | undefined,
): FeedRead[] {
  const out: FeedRead[] = [];
  const add = (at: number, day: number, price: number | null, from: FeedRead["from"]) => {
    if (price != null && price > 0) out.push({ at, day, price, from });
  };
  for (const r of rows) if (r.priceFrom === "row") add(r.row.ts, Math.floor(r.row.ts / DAY_S), r.price, "nearest");
  for (const [d, p] of daily ?? []) if ((d + 1) * DAY_S <= now) add((d + 1) * DAY_S - 1, d, p, "nearest");
  if (live) add(now, Math.floor(now / DAY_S), live.price, "today");
  return out.sort((a, b) => a.at - b.at);
}

/** The per-row replay. `live` sets the rate after the last row. A row the feed
 *  lane has not priced takes the nearest price within 7 days, `live`'s and the
 *  daily store's (`daily`) among them. */
export function replayPolaris(
  rows: PolarisFlowRow[],
  live: PolarisLive | null,
  now: number,
  daily?: [number, number][] | null,
): PolarisReplay {
  const out: PolarisReplayed[] = [];
  const unchained: string[] = [];
  const unbalanced: string[] = [];
  let prevColl = ZERO;
  let prevDebt = ZERO;
  for (const r of rows) {
    if (r.collBefore !== prevColl || r.debtBefore !== prevDebt) unchained.push(r.id);
    const legs: { bucket: string; amount: number }[] = [];
    const add = (bucket: string, v: bigint) => {
      if (v > ZERO) legs.push({ bucket, amount: units(v) });
    };
    const signed = (v: bigint, inKey: string, outKey: string) => {
      if (v > ZERO) add(inKey, v);
      else if (v < ZERO) add(outKey, -v);
    };
    if (r.kind === "liquidation") {
      // What the pool absorbed is Liquidated; what it passed on to the
      // other CDPs, a separate line; the surplus the owner's to claim.
      const taken = r.collChange < ZERO ? -r.collChange : ZERO;
      const surplus = r.surplus > taken ? taken : r.surplus > ZERO ? r.surplus : ZERO;
      const left = taken - surplus;
      const redistColl = r.redistColl > left ? left : r.redistColl > ZERO ? r.redistColl : ZERO;
      add(PF.collLiquidated, left - redistColl);
      add(PF.collRedistOut, redistColl);
      add(PF.surplus, surplus);
      if (r.collChange > ZERO) add(PF.deposited, r.collChange);
      if (r.debtChange < ZERO) {
        const cleared = -r.debtChange;
        const redistDebt = r.redistDebt > cleared ? cleared : r.redistDebt > ZERO ? r.redistDebt : ZERO;
        add(PF.debtLiquidated, cleared - redistDebt);
        add(PF.debtRedistOut, redistDebt);
      } else add(PF.borrowed, r.debtChange);
    } else {
      signed(r.collChange, PF.deposited, PF.withdrawn);
      signed(r.debtChange, PF.borrowed, PF.repaid);
    }
    add(PF.reward, r.bcTokenGain);
    signed(r.mintRedeemCollGain, PF.psmCollIn, PF.psmCollOut);
    add(PF.interest, r.accruedInterest);
    signed(r.mintRedeemDebtGain, PF.psmDebtIn, PF.psmDebtOut);
    add(PF.stability, r.stableGain);
    add(PF.settled, r.settled);
    const collSum = prevColl + r.collChange + r.mintRedeemCollGain + r.bcTokenGain;
    const debtSum = prevDebt + r.debtChange + r.accruedInterest + r.mintRedeemDebtGain - r.stableGain + r.settled;
    // Another CDP's liquidation passed on to this one arrives with no leg:
    // it is what the after-image holds past the legs, on an owner's row.
    const gainColl = r.kind === "owner" && r.newColl > collSum ? r.newColl - collSum : ZERO;
    const gainDebt = r.kind === "owner" && r.newDebt > debtSum ? r.newDebt - debtSum : ZERO;
    add(PF.collRedistIn, gainColl);
    add(PF.debtRedistIn, gainDebt);
    if (collSum + gainColl !== r.newColl || debtSum + gainDebt !== r.newDebt) unbalanced.push(r.id);
    out.push({
      row: r,
      legs,
      coll: units(r.newColl),
      debt: units(r.newDebt),
      price: r.price != null && r.price > 0 ? r.price : null,
      priceFrom: r.price != null && r.price > 0 ? "row" : "none",
      rate: 0,
    });
    prevColl = r.newColl;
    prevDebt = r.newDebt;
  }
  // The debt's rate from each row to the next: the next row's interest over
  // this row's debt and the time between; after the last, the live read's
  // pending interest over the recorded debt and the time since.
  for (let i = 0; i < out.length; i++) {
    const a = out[i];
    const next = out[i + 1];
    const dt = next ? next.row.ts - a.row.ts : live ? live.ts - a.row.ts : 0;
    const accrued = next ? units(next.row.accruedInterest) : live?.open ? live.accruedInterest : 0;
    const base = next ? a.debt : live?.open ? live.recordedDebt : 0;
    a.rate = dt > 0 && base > 0 && accrued > 0 ? (accrued / base) * (ONE_YEAR_S / dt) : 0;
  }
  const reads = feedReads(out, live, now, daily);
  for (const r of out) {
    if (r.priceFrom === "row") continue;
    const { read } = nearestRead(reads, r.row.ts);
    if (read) Object.assign(r, { price: read.price, priceFrom: read.from, near: read.day });
  }
  let peak = 0;
  let inColl = 0;
  let inDebt = 0;
  for (const r of out) {
    for (const l of r.legs) {
      if (PL_OUT_KEYS.has(l.bucket)) continue;
      if (PL_COLL_KEYS.has(l.bucket)) inColl += l.amount * (r.price ?? 0);
      else inDebt += l.amount;
    }
    peak = Math.max(peak, inColl, inDebt, r.coll * (r.price ?? 0), r.debt);
  }
  const scale = unitScaleFor(peak);
  return { replayed: out, unchained, unbalanced, grain: 10 ** scale, scale };
}

/** The live read's legs not yet written into the CDP, as positive amounts by
 *  bucket: collateral in pETH, debt in the stablecoin. An entire debt below
 *  zero is the stables the next touch mints to the holder. */
export function polarisPendingLegs(live: PolarisLive): { bucket: string; amount: number }[] {
  const out: { bucket: string; amount: number }[] = [];
  const add = (bucket: string, v: number) => {
    if (v > 0) out.push({ bucket, amount: v });
  };
  add(PF.reward, live.bcTokenGain);
  if (live.mintRedeemCollChange > 0) add(PF.psmCollIn, live.mintRedeemCollChange);
  else add(PF.psmCollOut, -live.mintRedeemCollChange);
  add(PF.interest, live.accruedInterest);
  if (live.mintRedeemDebtChange > 0) add(PF.psmDebtIn, live.mintRedeemDebtChange);
  else add(PF.psmDebtOut, -live.mintRedeemDebtChange);
  add(PF.stability, live.accruedStables);
  if (live.entireDebt < 0) add(PF.settled, -live.entireDebt);
  return out;
}

export interface PolarisFlowOptions {
  /** The market's stablecoin ("USDp", "GOLDp"). */
  stable: string;
  /** Unix seconds now; the page's clock. */
  now: number;
  /** The CDP is open (the page's verdict). */
  open: boolean;
  live: PolarisLive | null;
  /** The daily price store's pETH price for the market, `[UTC day, stablecoin
   *  per pETH]` ascending (`polarisSeriesKey`); null or absent where the store
   *  did not answer, and a day between events keeps the last event's price. */
  daily?: [number, number][] | null;
  /** The store's read failed, which leaves `daily` null too. */
  dailyUnread?: boolean;
}

/** The daily price store's series for a market's stablecoin
 *  (rails-ops reference/daily-prices.md), as the deployment's record names it. */
export function polarisSeriesKey(d: PolarisDeployment, stable: string): string | null {
  const market = POLARIS_MARKETS.find((m) => POLARIS_MARKET_CONFIG[m].stable.symbol === stable);
  return market ? d.dailyPrices[market] : null;
}

const COLL = "coll";
const DEBT = "debt";
export const PETH_SYMBOL = "pETH";

/** Why a row's price is not its block's, or that it has none. */
const unpricedWhy = (r: PolarisReplayed): string =>
  r.near != null
    ? `${PETH_SYMBOL} priced at the feed's price of ${formatDate(r.near * DAY_S)}, the nearest: the one at the event's block is not stored.`
    : `${PETH_SYMBOL} has no figure at an event whose block has no stored feed price, nor any within ${NEAR_DAYS} days of it.`;

/** A collateral leg at its row's price; with none it has no figure. */
const collLeg = (r: PolarisReplayed, l: { bucket: string; amount: number }, G: number): FlowLeg =>
  r.price != null
    ? { bucket: l.bucket, usd: l.amount * r.price * G, symbol: PETH_SYMBOL }
    : { bucket: l.bucket, usd: null, price: null, amount: l.amount, symbol: PETH_SYMBOL };

/** The CDP's rows as the Lifetime flows panel's timeline, in the market's
 *  stablecoin. Null with no rows. */
export function polarisFlowTimeline(rp: PolarisReplay, o: PolarisFlowOptions): FlowTimeline | null {
  const { replayed, grain: G, scale } = rp;
  if (replayed.length === 0) return null;
  const last = replayed[replayed.length - 1];
  const open = o.open && (last.coll > 0 || last.debt > 0);
  const live = open && o.live?.open ? o.live : null;
  const livePrice = live?.price != null && live.price > 0 ? live.price : null;
  const pending = live ? polarisPendingLegs(live) : [];
  const filled = new Set([...replayed.flatMap((r) => r.legs.map((l) => l.bucket)), ...pending.map((p) => p.bucket)]);
  const buckets = polarisFlowBuckets(filled);
  const slope = polarisSlope(rp, open ? live : null);

  const flowEvents: FlowEvent[] = replayed.map((r, i) => {
    const moved = { coll: false, debt: false };
    for (const l of r.legs) {
      if (PL_ACCRUAL_KEYS.has(l.bucket)) continue;
      if (PL_COLL_KEYS.has(l.bucket)) moved.coll = true;
      else moved.debt = true;
    }
    const unpriced = r.priceFrom !== "row" && (r.coll > 0 || r.legs.some((l) => PL_COLL_KEYS.has(l.bucket)));
    return {
      ...(unpriced
        ? {
            unsure: [
              {
                side: "collateral" as const,
                why: unpricedWhy(r),
                held: true,
              },
            ],
          }
        : {}),
      id: r.row.id,
      ts: r.row.ts,
      block: r.row.block,
      tick:
        r.row.kind === "liquidation"
          ? "liquidation"
          : moved.coll && moved.debt
            ? "both"
            : moved.coll
              ? "collateral"
              : "debt",
      legs: r.legs.map((l) =>
        PL_COLL_KEYS.has(l.bucket) ? collLeg(r, l, G) : { bucket: l.bucket, usd: l.amount * G, symbol: o.stable },
      ),
      tx: r.row.tx,
      // A liquidation is the liquidator's transaction.
      countsTx: r.row.kind === "owner",
      ...(r.row.byOther ? { byOther: true } : {}),
      balances: [
        { asset: COLL, symbol: PETH_SYMBOL, side: "collateral", amount: slope.held[i].coll, index: 1 },
        { asset: DEBT, symbol: o.stable, side: "debt", amount: slope.held[i].debt, index: 1 },
      ],
      prices: [...(r.price != null ? [{ asset: COLL, usd: r.price * G }] : []), { asset: DEBT, usd: G }],
    };
  });
  const days: FlowDayRow[] = daysFromEvents(
    buckets.map((b) => b.key),
    flowEvents,
  );

  const today = Math.floor(o.now / DAY_S);
  const endDay = open ? Math.max(today, Math.floor(last.row.ts / DAY_S) + 1) : Math.floor(last.row.ts / DAY_S) + 1;
  // Now: the live read's entire figures, else the last row's.
  const nowColl = open ? (live?.entireColl ?? last.coll) : 0;
  const nowDebt = open ? (live ? Math.max(0, live.entireDebt) : last.debt) : 0;
  // With no live price, the nearest within 7 days of now, named with its day.
  const nearNow =
    livePrice == null && open ? (nearestRead(feedReads(replayed, null, o.now, o.daily), o.now).read ?? null) : null;
  const pricedNow = livePrice ?? nearNow?.price ?? null;
  const priceNow = (pricedNow ?? 0) * G;

  // The collateral's price: the store's on each completed day, each event
  // day the feed's at its block, and today's. An event day with neither takes
  // the price its flows took, else it is a gap. Without the store, a day
  // between events keeps the last event's price.
  const daily = o.daily && o.daily.length > 0 ? o.daily : null;
  const collObs = new Map<number, number>();
  for (const [d, p] of daily ?? []) if (d < today && p > 0) collObs.set(d, p * G);
  const stands: PriceStands = [];
  for (const r of replayed)
    if (r.priceFrom === "row" && r.price != null) collObs.set(Math.floor(r.row.ts / DAY_S), r.price * G);
  for (const r of replayed) {
    const d = Math.floor(r.row.ts / DAY_S);
    if (collObs.has(d) || (d === today && livePrice != null)) continue;
    collObs.set(d, r.price != null ? r.price * G : Number.NaN);
    stands.push([d, r.near ?? null]);
  }
  if (livePrice != null) collObs.set(today, livePrice * G);
  // An open position with no price near today has a gap there: the last one
  // does not carry onto it.
  else if (open && !collObs.has(today)) {
    collObs.set(today, nearNow ? nearNow.price * G : Number.NaN);
    stands.push([today, nearNow?.day ?? null]);
  }
  // Each side's index at each day's close (or now): the straight line from
  // the day's last row to what the next row stated before its act, or after
  // the last row to the live read. The stablecoin is one grain a token.
  const firstDay = Math.floor(replayed[0].row.ts / DAY_S);
  const collRows: [number, number | null, number | null][] = [];
  const debtRows: [number, number | null, number | null][] = [];
  const unitObs: [number, number][] = [];
  let ei = -1;
  for (let d = firstDay; d <= endDay; d++) {
    unitObs.push([d, G]);
    const end = Math.min((d + 1) * DAY_S, o.now);
    while (ei + 1 < replayed.length && replayed[ei + 1].row.ts <= end) ei++;
    if (ei < 0) continue;
    const at = slope.at(ei, end);
    collRows.push([d, at.coll, null]);
    debtRows.push([d, null, at.debt]);
  }
  const indexes: FlowIndexes = { basis: "polaris-rows", assets: { [COLL]: collRows, [DEBT]: debtRows } };

  const assets: NonNullable<FlowTimeline["live"]["assets"]> = [];
  if (open) {
    if (nowColl > 0)
      assets.push({
        side: "collateral",
        symbol: PETH_SYMBOL,
        amount: nowColl,
        usd: nowColl * priceNow,
        ...(pricedNow == null ? { unpriced: true as const } : {}),
      });
    if (nowDebt > 0) assets.push({ side: "debt", symbol: o.stable, amount: nowDebt, usd: nowDebt * G });
  }
  return {
    unit: { symbol: o.stable, scale },
    buckets,
    days,
    live: {
      collateralUsd: open ? nowColl * priceNow : 0,
      debtUsd: open ? nowDebt * G : 0,
      assets,
      ...(nearNow && nowColl > 0
        ? {
            unsure: [
              {
                side: "collateral" as const,
                why: `${PETH_SYMBOL} is valued at the feed's price of ${formatDate(nearNow.day * DAY_S)}: its current price was not read.`,
              },
            ],
          }
        : {}),
      ...(pending.length
        ? {
            pendingFrom: {
              block: live?.block,
              ...(nearNow ? { price: `the feed's price of ${formatDate(nearNow.day * DAY_S)}` } : {}),
            },
            pending: pending.map((p) =>
              PL_COLL_KEYS.has(p.bucket)
                ? { bucket: p.bucket, symbol: PETH_SYMBOL, usd: pricedNow != null ? p.amount * priceNow : null }
                : { bucket: p.bucket, symbol: o.stable, usd: p.amount * G },
            ),
          }
        : {}),
    },
    ...estimatedNow(open, [last.coll, live?.entireColl], [last.debt, live?.entireDebt]),
    todayPrices: { ...(pricedNow != null ? { [COLL]: priceNow } : {}), [DEBT]: G },
    dailyPrices: { [COLL]: [...collObs].sort((a, b) => a[0] - b[0]), [DEBT]: unitObs },
    ...(stands.length > 0 ? { priceStands: { [COLL]: stands } } : {}),
    priceMarks: { [COLL]: polarisPriceMarks(rp, o, live) },
    seriesCarry: true,
    ...(daily
      ? {}
      : {
          carriedWhy: {
            [COLL]: `${o.dailyUnread ? "the daily price store did not answer" : "no daily price is stored for this day"}, so a day between events keeps the last event's price.`,
          },
        }),
    indexes,
    today: open ? today : endDay,
    labels: { collateral: "Collateral", debt: "Debt" },
    words: polarisFlowWords(o.stable, daily != null),
  };
}

/** The price view's marks for pETH (ui-jobs 328 step 6): each priced row on
 *  its day, and the liquidation level at the market's minimum (MCR, the
 *  line in every mode), debt × 115% ÷ collateral after each event, the
 *  figure the event sheet's "Liquidates at" and `polarisCrAtEvent`'s ratio
 *  rest on, held between events; today at the live read's entire figures. */
function polarisPriceMarks(rp: PolarisReplay, o: PolarisFlowOptions, live: PolarisLive | null): PriceMarks {
  const mcr = POLARIS_MCR_PCT / 100;
  const liq = (debt: number, coll: number) => (debt > 0 && coll > 0 ? (debt * mcr) / coll : null);
  const events: NonNullable<PriceMarks["events"]> = rp.replayed
    .filter((r) => r.priceFrom === "row" && r.price != null)
    .map((r) => ({
      day: Math.floor(r.row.ts / DAY_S),
      price: r.price as number,
      block: r.row.block,
      tone: r.row.kind === "liquidation" ? "liquidation" : "event",
    }));
  const level = levelByDay(
    rp.replayed.map((r) => ({
      ts: r.row.ts,
      block: r.row.block,
      holds: r.coll > 0 && r.debt > 0,
      liquidation: r.row.kind === "liquidation",
      r,
    })),
    {
      now: o.now,
      at: ({ r }) => liq(r.debt, r.coll),
      live: live ? liq(Math.max(0, live.entireDebt), live.entireColl) : null,
    },
  );
  const pct = `${POLARIS_MCR_PCT}%`;
  return {
    events,
    ...(level
      ? {
          level: {
            ...level,
            formula: `debt × ${pct} ÷ collateral after each event`,
            summary: `Liquidation price — the price of pETH, in ${o.stable}, at which the position's collateral ratio meets the market's minimum, ${pct}: the debt times the minimum ratio, divided by the collateral. The minimum is the same in every mode. Between events it holds: the interest and peg stability module (PSM) shares built up since an event are written in at the next.`,
            here: {
              live: "Here at the position's entire collateral and debt as the live read states them at the latest block.",
              read: "Here at the collateral and debt the position's event at block {block} wrote in.",
            },
          },
          help: `on the same days; the red line is where the position liquidates, its debt × ${pct} ÷ its collateral after each event, the market's minimum.`,
        }
      : {}),
  };
}

/** One wei: the balance a row that left a side at zero states to the model
 *  where that side grows before the next row (a PSM share can add debt to a
 *  CDP that owes none), so the side's line has a figure to grow from. */
const ONE_WEI = 1e-18;

/** Each side's line between rows. From row i the side runs in a straight
 *  line from its stated after to what row i+1 stated before its holder's act
 *  (its after less `collChange` / `debtChange`), over the time between them;
 *  after the last row, to the live read's entire figure at its block, where
 *  there is one, and held there. `held` is what each row states to the model
 *  (its after, or one wei on a side at zero that grows), and `at` the side's
 *  index at a moment after row i: what it holds then over `held`, so each
 *  row's index at the row is 1. */
export function polarisSlope(
  rp: PolarisReplay,
  live: PolarisLive | null,
): {
  held: { coll: number; debt: number }[];
  at: (i: number, ts: number) => { coll: number; debt: number };
} {
  const rs = rp.replayed;
  const ends = rs.map((r, i) => {
    const next = rs[i + 1];
    if (next)
      return {
        until: next.row.ts,
        coll: units(next.row.newColl - next.row.collChange),
        debt: units(next.row.newDebt - next.row.debtChange),
      };
    if (live?.open) return { until: live.ts, coll: live.entireColl, debt: Math.max(0, live.entireDebt) };
    return { until: r.row.ts, coll: r.coll, debt: r.debt };
  });
  const from = (stated: number, to: number) => (stated > 0 ? stated : to > 0 ? ONE_WEI : 0);
  const held = rs.map((r, i) => ({
    coll: from(Math.max(0, r.coll), ends[i].coll),
    debt: from(Math.max(0, r.debt), ends[i].debt),
  }));
  // A side the next row's legs take to zero runs to (nearly) zero: an index
  // is never zero, or the day after would read the one before it.
  const ratio = (to: number, h: number) => (h > 0 ? Math.max(to / h, 1e-12) : 1);
  return {
    held,
    at: (i, ts) => {
      const span = ends[i].until - rs[i].row.ts;
      const f = span > 0 ? Math.min(1, Math.max(0, (ts - rs[i].row.ts) / span)) : 1;
      return {
        coll: 1 + f * (ratio(ends[i].coll, held[i].coll) - 1),
        debt: 1 + f * (ratio(ends[i].debt, held[i].debt) - 1),
      };
    },
  };
}

/** The panel's words for a Polaris CDP. */
export function polarisFlowWords(stable: string, daily = false): NonNullable<FlowTimeline["words"]> {
  const built = "in a straight line to what its next event wrote in (after the last, to the live read)";
  return {
    held: "Still deposited",
    restBySide: {
      collateral: "Market move and pETH built up since the last event",
      debt: "Built up since the last event",
    },
    restNote: {
      collateral: `the change in pETH's price, in ${stable}, since each flow, and the reward pETH and peg stability module (PSM) shares built up since the position's last event, ${built}`,
      debt: `the interest, stability gains and peg stability module (PSM) shares built up on the debt since the position's last event, ${built}`,
    },
    basis: {
      collateral: `Every figure is in ${stable}, the market's stablecoin; each pETH flow is converted at the market's price feed at its block, or where that is not stored at the nearest price within ${NEAR_DAYS} days.`,
      debt: `Every figure is in ${stable}, the market's stablecoin.`,
    },
    heldBasis: {
      collateral: daily
        ? `the pETH the position held after its last event by then, with the reward pETH and peg stability module (PSM) shares built up since, ${built}, at the feed's price at the close of that day, in ${stable}; at the latest block, the feed's price.`
        : `the pETH the position held after its last event by then, with the reward pETH and peg stability module (PSM) shares built up since, ${built}, at the feed's price at that event, in ${stable}; at the latest block, the feed's price.`,
      debt: `the ${stable} the position's last event recorded by then, with the interest, stability gains and peg stability module (PSM) shares built up since, ${built}, to the end of that day.`,
    },
    linePrices: daily
      ? `in ${stable}, with the collateral at the feed's price at each day's close and both sides running from each event to what the next one wrote in`
      : `in ${stable}, with the collateral at the feed's price of its latest event and both sides running from each event to what the next one wrote in`,
    moment: {
      noPrice: {
        collateral: "No price is recorded for this day, so the collateral is stated in pETH only.",
      },
      notes: [],
    },
  };
}

/** The rows as the event cards' sums read them (lib/shared/flow-focus.ts):
 *  each row's legs in the model's figures (the stablecoin in grains) and in
 *  tokens, the legs the day rows add up. Each side's figure just before and
 *  once the row's transaction had run is the transaction's last row's balance
 *  at that row's price, less the transaction's acts (what built up since the
 *  last touch stays in the before: it had built up by the block). */
export function polarisFocusEvents(rp: PolarisReplay, stable: string): FocusEvent[] {
  const { replayed, grain: G } = rp;
  const byTx = new Map<string, PolarisReplayed[]>();
  for (const r of replayed) {
    const k = r.row.tx ?? r.row.id;
    const list = byTx.get(k);
    if (list) list.push(r);
    else byTx.set(k, [r]);
  }
  return replayed.map((r) => {
    const tx = byTx.get(r.row.tx ?? r.row.id) ?? [r];
    const lastOf = tx[tx.length - 1];
    let collMove = 0;
    let debtMove = 0;
    for (const t of tx)
      for (const l of t.legs) {
        if (PL_ACCRUAL_KEYS.has(l.bucket)) continue;
        const sign = PL_OUT_KEYS.has(l.bucket) ? -1 : 1;
        if (PL_COLL_KEYS.has(l.bucket)) collMove += sign * l.amount;
        else debtMove += sign * l.amount;
      }
    const collHeld = Math.max(0, lastOf.coll);
    const debtHeld = Math.max(0, lastOf.debt);
    const collPrice = (lastOf.price ?? Number.NaN) * G;
    return {
      id: r.row.id,
      ts: r.row.ts,
      ...(r.row.tx ? { tx: r.row.tx } : {}),
      legs: r.legs.map((l) =>
        PL_COLL_KEYS.has(l.bucket)
          ? {
              ...collLeg(r, l, G),
              amount: l.amount,
              ...(PL_ACCRUAL_KEYS.has(l.bucket) ? { accrual: true } : {}),
            }
          : {
              bucket: l.bucket,
              usd: l.amount * G,
              amount: l.amount,
              symbol: stable,
              ...(PL_ACCRUAL_KEYS.has(l.bucket) ? { accrual: true } : {}),
            },
      ),
      sides: {
        collateral: {
          before: Math.max(0, collHeld - collMove) * collPrice,
          after: collHeld * collPrice,
          amount: collMove,
          symbol: PETH_SYMBOL,
          held: collHeld,
        },
        debt: {
          before: Math.max(0, debtHeld - debtMove) * G,
          after: debtHeld * G,
          amount: debtMove,
          symbol: stable,
          held: debtHeld,
        },
      },
      rate: r.rate * 100,
    };
  });
}

/** What the Explanation counts. */
export interface PolarisFlowFacts {
  /** Each line's tokens over the life, what has built up since the last event
   *  included where the live read answered. */
  sums: FlowSums;
  /** What it holds and owes now; null where an open position's was not read. A
   *  debt under zero is what the next event mints to the holder. */
  now: TokensNow | null;
  /** Collateral-moving rows priced at their block, at the nearest price
   *  within 7 days, at today's read, and not at all. */
  pricing: Record<PolarisPriceFrom, number>;
  liquidated: boolean;
  /** Rows that minted gains to the holder. */
  settledRows: number;
  /** The days between events took the daily price store's price, or kept the
   *  last event's where the store did not answer (`unread`) or holds none
   *  (`empty`); null where no completed day with collateral lies between them. */
  between: "store" | "unread" | "empty" | null;
}

export function polarisFlowFacts(
  rp: PolarisReplay,
  live: PolarisLive | null,
  daily: [number, number][] | null = null,
  open = rp.replayed.at(-1)?.coll !== 0,
  o: { now?: number; dailyUnread?: boolean } = {},
): PolarisFlowFacts {
  const pricing: Record<PolarisPriceFrom, number> = { row: 0, nearest: 0, today: 0, none: 0 };
  for (const r of rp.replayed) if (r.legs.some((l) => PL_COLL_KEYS.has(l.bucket))) pricing[r.priceFrom]++;
  const rs = rp.replayed;
  // A debt under zero is minted at the next event, not yet.
  const pending = live?.open ? polarisPendingLegs(live).filter((l) => l.bucket !== PF.settled) : [];
  const last = rs.at(-1);
  // A completed day the collateral was held through with no event of its own.
  const dayOf = (ts: number) => Math.floor(ts / DAY_S);
  const quiet = rs.some((r, i) => {
    const next = rs[i + 1]?.row.ts ?? (open ? o.now : undefined);
    return r.coll > 0 && next != null && dayOf(next) - dayOf(r.row.ts) > 1;
  });
  return {
    sums: tokenSums([...rs, { legs: pending }]),
    now: tokensNow(open, live && { coll: live.entireColl, debt: live.entireDebt }, {
      coll: last?.coll ?? 0,
      debt: last?.debt ?? 0,
    }),
    pricing,
    liquidated: rs.some((r) => r.row.kind === "liquidation"),
    settledRows: rs.filter((r) => r.legs.some((l) => l.bucket === PF.settled)).length,
    between: !quiet ? null : daily && daily.length > 0 ? "store" : o.dailyUnread ? "unread" : "empty",
  };
}
