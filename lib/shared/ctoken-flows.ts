// Lifetime flows for a Compound V2-family account (Compound V2; Moonwell on
// Ethereum and on Base, its forks): the page's rows replayed into the day rows
// the Lifetime flows panel reads (lib/shared/flows-timeline.ts; rails-ops
// reference/lifetime-flows-scrubber.md, "Compound V2").
// ----------------------------------------------------------------------------
// One account holds supplies (cTokens) and borrows on several markets under
// one account liquidity, so the panel is in USD with an asset per market, as
// the Aave family's is. A family adapter maps its rows onto `CTokenFlowRow`
// (lib/compound-v2/flows.ts); everything below is the family's.
//
// Every row states the market's balance just before and after it: the supply
// as cTokens × the market's exchange rate at the row's block, the debt as the
// emitted accountBorrows (interest to that block included) and that less or
// plus the act. So the replay splits every move to the base unit, per market:
//
//     supply before − supply after the market's last row = interest earned
//     supply after − supply before                       = the act (supply,
//                                                          withdraw, transfer,
//                                                          seizure)
//     debt before − debt after the market's last row     = interest accrued
//     debt after − debt before                           = the act (borrow,
//                                                          repay, liquidation)
//
// and each side's lines add to the recorded balances at every row. A row with
// no balance of a side moves nothing on it (a fork's liquidation row whose debt
// move rides the liquidator's RepayBorrow row: the adapter books that row as
// the liquidation).
//
// Between rows a balance grows by its market's index (`FlowIndexes`, basis
// "ctoken-rows"): the supply by the exchange rate the rows state, in a straight
// line from one row to the next; the debt by its growth, each row's debt
// before over the last row's debt after; after the last row, to the live read
// (the market's exchange rate and borrow balance now), else grown by its APY
// now (lib/shared/ctoken-index.ts).
// Prices: each row's at its block where the page read it, else the nearest
// priced row's on the market; between events the daily store's price for the
// day where the family passes one (Moonwell), else the last price is carried
// (`seriesCarry`); today's is the live read's.
//
// Pure: tested offline in scripts/verify/verify-compound-v2-flows.ts.

import type { LedgerKind } from "@/lib/shared/ctoken-ledger";
import type { AssetBalance, FocusEvent } from "@/lib/shared/flow-focus";
import type {
  FlowBucket,
  FlowDayRow,
  FlowEvent,
  FlowIndexes,
  FlowLeg,
  FlowSide,
  FlowTimeline,
  FlowWords,
} from "@/lib/shared/flows-timeline";
import { daysFromEvents, flowLeg, livePriced, STALE_DAYS, sumLeg, unreadToday } from "@/lib/shared/flows-timeline";
import { indexAt, type IndexKnot } from "@/lib/shared/ctoken-index";
import { priceText, shownUsd } from "@/lib/shared/shown-usd";

/** A row valued at another row's price, both blocks named. */
export const nearestPriceNote = (priceBlock: number, rowBlock: number, priceDay?: number): string =>
  `price at block ${priceBlock.toLocaleString("en-US")}${onDay(priceDay)}, the nearest read on this market; this row is at block ${rowBlock.toLocaleString("en-US")}`;
const cents = (v: number): number => Math.round(v * 100) / 100;
const DAY_S = 86_400;
const DUST = 1e-12;

/** Bucket keys. */
export const CT = {
  supplied: "ct-supplied",
  received: "ct-received",
  seizedIn: "ct-seized-in",
  earned: "ct-earned",
  withdrawn: "ct-withdrawn",
  sent: "ct-sent",
  seized: "ct-seized",
  borrowed: "ct-borrowed",
  accrued: "ct-accrued",
  repaid: "ct-repaid",
  liquidated: "ct-liquidated",
} as const;

const SUPPLY_KEYS = new Set<string>([
  CT.supplied,
  CT.received,
  CT.seizedIn,
  CT.earned,
  CT.withdrawn,
  CT.sent,
  CT.seized,
]);
const OUT_KEYS = new Set<string>([CT.withdrawn, CT.sent, CT.seized, CT.repaid, CT.liquidated]);
export const ACCRUAL_KEYS: ReadonlySet<string> = new Set<string>([CT.earned, CT.accrued]);

/** The family's words: "cToken" / "mToken", and its brand. */
export interface CTokenVocab {
  brand: string;
  receipt: string;
}

/** Every bucket the family can fill, in drawing order. */
export function ctokenFlowBuckets(v: CTokenVocab): FlowBucket[] {
  return [
    { key: CT.supplied, label: "Supplied", event: "Supply", side: "collateral", dir: "in" },
    {
      key: CT.received,
      label: "Received by transfer",
      event: "Transferred in",
      side: "collateral",
      dir: "in",
      hatch: "grid",
    },
    {
      key: CT.seizedIn,
      label: "Seized as liquidator",
      event: "Seized collateral received",
      side: "collateral",
      dir: "in",
      hatch: "checker",
    },
    // Interest is dashed (rails-ops reference/lifetime-flows-scrubber.md): the
    // event's words name none, since it moves on most events.
    { key: CT.earned, label: "Interest earned", event: "", side: "collateral", dir: "in", hatch: "dashes" },
    { key: CT.withdrawn, label: "Withdrawn", event: "Withdraw", side: "collateral", dir: "out" },
    {
      key: CT.sent,
      label: `${v.receipt}s sent`,
      event: "Transferred out",
      side: "collateral",
      dir: "out",
      hatch: "dots",
    },
    {
      key: CT.seized,
      label: "Seized in liquidations",
      event: "Liquidation",
      side: "collateral",
      dir: "out",
      tone: "liquidation",
      hatch: "forward",
      link: "liquidation",
    },
    { key: CT.borrowed, label: "Borrowed", event: "Borrow", side: "debt", dir: "in" },
    { key: CT.accrued, label: "Interest accrued", event: "", side: "debt", dir: "in", hatch: "dashes" },
    { key: CT.repaid, label: "Repaid", event: "Repay", side: "debt", dir: "out" },
    {
      key: CT.liquidated,
      label: "Repaid by liquidators",
      event: "Liquidation",
      side: "debt",
      dir: "out",
      tone: "liquidation",
      hatch: "forward",
      link: "liquidation",
    },
  ];
}

/** One row as the replay reads it: underlying amounts in human units. */
export interface CTokenFlowRow {
  id: string;
  /** Unix seconds. */
  ts: number;
  block: number;
  tx?: string;
  kind: LedgerKind;
  /** The market key, the asset of the model. */
  market: string;
  symbol: string;
  /** The underlying token's address, for the asset's icon (the timeline's
   *  `addresses`); null where the market has none (cETH) or the page has
   *  not read it. */
  underlying: string | null;
  /** The market's supply and debt just before and after the row; null where
   *  the row states none of that side. */
  supplyBefore: number | null;
  supplyAfter: number | null;
  debtBefore: number | null;
  debtAfter: number | null;
  /** Underlying per whole cToken at the row's block (supply rows). */
  exchangeRate: number | null;
  /** The row's own underlying amount, for the checks. */
  amount: number | null;
  /** USD per underlying token at the row's block, where it was read. */
  price: number | null;
  /** In Compound V2's ETH years, the two factors the price is composed from:
   *  the market's price in ETH and USDC's, at the row's block. */
  ethFactor?: { eth: number; usdcEth: number };
  /** The nearest price read on the market, where the row has none of its own
   *  and the rows are a stretch, which can lack the row it comes from. */
  nearest?: CTokenRead;
  /** Why the row has no price of its own, where the page asked: the oracle gave
   *  none at the block, or the read failed. */
  noPrice?: "none" | "unread";
  /** Whether the account's owner made the transaction (false: a liquidator,
   *  the sender of a transfer). Default true. */
  byOwner?: boolean;
}

/** What the page's live read states now, per market. */
export interface CTokenLiveMarket {
  /** The market's underlying, for one no row names. */
  symbol?: string;
  /** Null where not read: today's balance is then not stated. */
  supply: number | null;
  debt: number | null;
  /** Underlying per whole cToken now. */
  exchangeRate: number | null;
  price: number | null;
  /** The block the live read stands at, where it names one (ui-jobs 743). */
  block?: number | null;
  /** The market's rates now, as APYs (lib/comptroller/apy.ts). */
  supplyApr: number | null;
  borrowApr: number | null;
}

export interface CTokenFlowOptions {
  vocab: CTokenVocab;
  /** Unix seconds now; the page's clock. */
  now: number;
  /** The live read by market, where the page has one. */
  live: Record<string, CTokenLiveMarket> | null;
  /** The live read ended with no answer: no balance today is known. */
  liveFailed?: boolean;
  /** Today's oracle price by market, for a market no row priced. */
  todayPrices?: Record<string, number>;
  /** A daily price per market, [UTC day, USD] ascending (the shared daily
   *  price store's, rails-ops reference/daily-prices.md): each day no row
   *  priced takes it, so a quiet market is valued at its day's price. */
  dailyPrices?: Record<string, [number, number][]>;
  /** The block each daily price was read at, by market and day. */
  dailyBlocks?: Record<string, Record<number, number>>;
  /** Where the account stands before the rows, which are then a stretch of its
   *  life; unset, they are the whole of it. */
  opening?: CTokenOpening;
}

/** A price with the block it was read at, and an ETH-year one's factors. */
export interface CTokenRead {
  usd: number;
  block: number;
  factor?: { eth: number; usdcEth: number };
}

/** The account as the events before a stretch left it. */
export interface CTokenOpening {
  /** 0 where the stretch opens the life. */
  events: number;
  /** Unix seconds of the last of them. */
  ts: number;
  /** Some event of the whole life moved debt. */
  borrower: boolean;
  /** In the order the account entered them. A side no event has stated has a
   *  null time. */
  markets: {
    market: string;
    symbol: string;
    underlying: string | null;
    supply: number;
    supplyIndex: number | null;
    supplyTs: number | null;
    debt: number;
    debtIndex: number;
    debtTs: number | null;
    /** What its last event was valued at, and the last price read at an event
     *  of its own. */
    price: CTokenRead | null;
    own: (CTokenRead & { ts: number }) | null;
  }[];
  /** Each line's running total by market; `usd` null where an event behind it
   *  has no price. */
  lines: { bucket: string; symbol: string; amount: number; usd: number | null; events: number }[];
  /** Each market's first index after the stretch; null where none follows. */
  next: Record<string, { supply: IndexKnot | null; debt: IndexKnot | null }>;
}

/** The opening among the stretch's events, as one before them all. */
export const CTOKEN_OPENING_ID = "opening";

/** A replayed row: its legs in tokens and the market's balances after it. */
export interface CTokenReplayed {
  ev: CTokenFlowRow;
  /** The price the row is valued at, and whether it was the row's own read
   *  (else the nearest priced row's on the market, else today's). */
  price: number;
  ownPrice: boolean;
  /** The block of the row whose price this row takes, where it is another
   *  row's (the nearest read on its market), or the latest read's where it
   *  names one; null for its own. */
  priceBlock: number | null;
  /** Priced at the latest read: not complete, on another basis. */
  latestRead?: true;
  /** A nearest read in Compound's ETH years: that row's two factors. */
  priceFactor?: { eth: number; usdcEth: number };
  /** The UTC day of `priceBlock`, where the page knows it and the row says why
   *  it has no price of its own (`CTokenFlowRow.noPrice`). */
  priceDay?: number;
  legs: { bucket: string; amount: number }[];
  /** The market's supply and debt after the row. */
  supply: number;
  debt: number;
  /** The market's supply index (its exchange rate) and debt index at the row. */
  supplyIndex: number | null;
  debtIndex: number;
}

/** Oldest first: by block, then the row's position within it (the adapter
 *  hands rows in the chain's order). */
function ordered(rows: CTokenFlowRow[]): CTokenFlowRow[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => a.r.block - b.r.block || a.i - b.i)
    .map((x) => x.r);
}

/** Whether two times are near enough for one's price to stand for the other's. */
const near = (a: number, b: number): boolean => Math.abs(a - b) <= STALE_DAYS * DAY_S;

/** The price each row is valued at: its own, else the nearest priced row's
 *  on its market (by time), else today's. A row whose price was not read takes
 *  one within `STALE_DAYS` or none (0): never today's. */
function pricesFor(
  rows: CTokenFlowRow[],
  todayPrice: (market: string) => number | null,
  todayBlock: (market: string) => number | null,
  dayOf: (block: number) => number | null,
): {
  price: number;
  own: boolean;
  block: number | null;
  day?: number;
  latest?: true;
  factor?: { eth: number; usdcEth: number };
}[] {
  const priced = new Map<
    string,
    { ts: number; price: number; block: number; factor?: { eth: number; usdcEth: number } }[]
  >();
  for (const r of rows)
    if (r.price != null && r.price > 0) {
      const list = priced.get(r.market) ?? [];
      list.push({ ts: r.ts, price: r.price, block: r.block, ...(r.ethFactor ? { factor: r.ethFactor } : {}) });
      priced.set(r.market, list);
    }
  const dayAt = (r: CTokenFlowRow, block: number) => {
    const day = r.noPrice ? dayOf(block) : null;
    return day != null ? { day } : {};
  };
  return rows.map((r) => {
    if (r.price != null && r.price > 0) return { price: r.price, own: true, block: null };
    if (r.nearest) {
      const { usd, block, factor } = r.nearest;
      const day = dayOf(block);
      if (r.noPrice === "unread" && day != null && !near(day * DAY_S, r.ts)) return NOT_READ;
      return { price: usd, own: false, block, ...(factor ? { factor } : {}), ...dayAt(r, block) };
    }
    const list = priced.get(r.market);
    if (list && list.length > 0) {
      let best = list[0];
      for (const p of list) if (Math.abs(p.ts - r.ts) < Math.abs(best.ts - r.ts)) best = p;
      if (r.noPrice === "unread" && !near(best.ts, r.ts)) return NOT_READ;
      return {
        price: best.price,
        own: false,
        block: best.block,
        ...(best.factor ? { factor: best.factor } : {}),
        ...dayAt(r, best.block),
      };
    }
    if (r.noPrice === "unread") return NOT_READ;
    return { price: todayPrice(r.market) ?? 0, own: false, block: todayBlock(r.market), latest: true as const };
  });
}

const NOT_READ = { price: 0, own: false, block: null };

/** The UTC day a block is in, from the rows, what stands before them and the
 *  daily store's closing blocks; null where none of them settles it. */
function dayOfBlock(
  rows: readonly CTokenFlowRow[],
  o: Pick<CTokenFlowOptions, "opening" | "dailyBlocks">,
): (block: number) => number | null {
  const closes = new Map<number, number>();
  for (const byDay of Object.values(o.dailyBlocks ?? {}))
    for (const [day, block] of Object.entries(byDay)) closes.set(Number(day), block);
  return (block) => {
    const ts =
      rows.find((r) => r.block === block)?.ts ?? o.opening?.markets.find((m) => m.own?.block === block)?.own?.ts;
    if (ts != null) return Math.floor(ts / DAY_S);
    for (const [day, close] of closes) {
      const before = closes.get(day - 1);
      if (before != null && before < block && block <= close) return day;
    }
    return null;
  };
}

/** The per-row replay. */
export function replayCToken(
  rows: CTokenFlowRow[],
  o: Pick<CTokenFlowOptions, "todayPrices" | "live" | "opening" | "dailyBlocks">,
): CTokenReplayed[] {
  const evs = ordered(rows);
  const today = (m: string) => o.live?.[m]?.price ?? o.todayPrices?.[m] ?? null;
  // The live read's block, where its price is the one taken.
  const todayBlock = (m: string) => (o.live?.[m]?.price != null ? (o.live[m].block ?? null) : null);
  const prices = pricesFor(evs, today, todayBlock, dayOfBlock(evs, o));
  const supply = new Map<string, number>();
  const debt = new Map<string, number>();
  const debtIdx = new Map<string, number>();
  const rate = new Map<string, number>();
  for (const m of o.opening?.markets ?? []) {
    supply.set(m.market, m.supply);
    debt.set(m.market, m.debt);
    debtIdx.set(m.market, m.debtIndex);
    if (m.supplyIndex != null) rate.set(m.market, m.supplyIndex);
  }
  return evs.map((ev, i) => {
    const m = ev.market;
    const legs: { bucket: string; amount: number }[] = [];
    const add = (bucket: string, amount: number) => {
      if (Math.abs(amount) > DUST) legs.push({ bucket, amount });
    };
    if (ev.supplyBefore != null && ev.supplyAfter != null) {
      add(CT.earned, ev.supplyBefore - (supply.get(m) ?? 0));
      const act = ev.supplyAfter - ev.supplyBefore;
      switch (ev.kind) {
        case "transfer_in":
          add(CT.received, act);
          break;
        case "seize_in":
          add(CT.seizedIn, act);
          break;
        case "transfer_out":
          add(CT.sent, -act);
          break;
        case "seize_liquidator":
        case "seize_protocol":
          add(CT.seized, -act);
          break;
        default:
          if (act >= 0) add(CT.supplied, act);
          else add(CT.withdrawn, -act);
      }
      supply.set(m, ev.supplyAfter);
      if (ev.exchangeRate != null && ev.exchangeRate > 0) rate.set(m, ev.exchangeRate);
    }
    if (ev.debtBefore != null && ev.debtAfter != null) {
      const last = debt.get(m) ?? 0;
      // The debt's index: its growth from the market's last row to this one.
      const idx = debtIdx.get(m) ?? 1;
      debtIdx.set(m, last > DUST ? (idx * ev.debtBefore) / last : idx);
      add(CT.accrued, ev.debtBefore - last);
      const act = ev.debtAfter - ev.debtBefore;
      if (ev.kind === "liquidation") add(CT.liquidated, -act);
      else if (act >= 0) add(CT.borrowed, act);
      else add(CT.repaid, -act);
      debt.set(m, ev.debtAfter);
    }
    return {
      ev,
      price: prices[i].price,
      ownPrice: prices[i].own,
      priceBlock: prices[i].block,
      ...(prices[i].latest ? { latestRead: true as const } : {}),
      ...(prices[i].factor ? { priceFactor: prices[i].factor } : {}),
      ...(prices[i].day != null ? { priceDay: prices[i].day } : {}),
      legs,
      supply: supply.get(m) ?? 0,
      debt: debt.get(m) ?? 0,
      supplyIndex: rate.get(m) ?? null,
      debtIndex: debtIdx.get(m) ?? 1,
    };
  });
}

// ── The indexes between rows ────────────────────────────────────────────────

type Knot = IndexKnot;

/** Each market's supply and debt index knots: one per row that states it,
 *  and now from the live read. */
export interface CTokenIndexes {
  supply: Map<string, Knot[]>;
  debt: Map<string, Knot[]>;
  supplyApr: Map<string, number | null>;
  borrowApr: Map<string, number | null>;
}

export function ctokenIndexes(
  replayed: CTokenReplayed[],
  o: Pick<CTokenFlowOptions, "now" | "live" | "opening">,
): CTokenIndexes {
  const supply = new Map<string, Knot[]>();
  const debt = new Map<string, Knot[]>();
  const push = (map: Map<string, Knot[]>, m: string, k: Knot) => {
    const list = map.get(m) ?? [];
    list.push(k);
    map.set(m, list);
  };
  const owed = new Map<string, number>();
  for (const m of o.opening?.markets ?? []) {
    if (m.supplyTs != null && m.supplyIndex != null) push(supply, m.market, [m.supplyTs, m.supplyIndex]);
    if (m.debtTs != null) {
      push(debt, m.market, [m.debtTs, m.debtIndex]);
      owed.set(m.market, m.debt);
    }
  }
  for (const r of replayed) {
    const m = r.ev.market;
    const { ts } = r.ev;
    if (r.ev.supplyAfter != null && r.supplyIndex != null) push(supply, m, [ts, r.supplyIndex]);
    if (r.ev.debtAfter != null) {
      push(debt, m, [ts, r.debtIndex]);
      owed.set(m, r.debt);
    }
  }
  for (const [m, next] of Object.entries(o.opening?.next ?? {})) {
    if (next.supply) push(supply, m, next.supply);
    if (next.debt) push(debt, m, next.debt);
  }
  return indexesToNow(supply, debt, (m) => owed.get(m) ?? 0, o);
}

/** The knots with the live read's, where it states the market and no event
 *  follows a stretch; `owed` is each market's debt at its last. */
export function indexesToNow(
  supply: Map<string, Knot[]>,
  debt: Map<string, Knot[]>,
  owed: (market: string) => number,
  o: Pick<CTokenFlowOptions, "now" | "live" | "opening">,
): CTokenIndexes {
  for (const [m, knots] of supply) {
    const l = o.live?.[m];
    if (o.opening?.next[m]?.supply || l?.exchangeRate == null) continue;
    if (l.exchangeRate > 0 && o.now > knots[knots.length - 1][0]) knots.push([o.now, l.exchangeRate]);
  }
  for (const [m, knots] of debt) {
    const l = o.live?.[m];
    if (o.opening?.next[m]?.debt || l?.debt == null) continue;
    const [ts, index] = knots[knots.length - 1];
    if (owed(m) > DUST && l.debt > 0 && o.now > ts) knots.push([o.now, (index * l.debt) / owed(m)]);
  }
  const supplyApr = new Map<string, number | null>();
  const borrowApr = new Map<string, number | null>();
  for (const m of new Set([...supply.keys(), ...debt.keys()])) {
    supplyApr.set(m, o.live?.[m]?.supplyApr ?? null);
    borrowApr.set(m, o.live?.[m]?.borrowApr ?? null);
  }
  return { supply, debt, supplyApr, borrowApr };
}

/** A balance a row recorded, at `ts`: grown by its market's index since. */
export function grownAt(
  ix: CTokenIndexes,
  market: string,
  side: FlowSide,
  recorded: number,
  anchor: number | null,
  ts: number,
): number {
  if (!(recorded > 0) || anchor == null || !(anchor > 0)) return recorded;
  const knots = (side === "collateral" ? ix.supply : ix.debt).get(market) ?? [];
  const apr = (side === "collateral" ? ix.supplyApr : ix.borrowApr).get(market) ?? null;
  const at = indexAt(knots, ts, apr);
  return at != null ? (recorded * at) / anchor : recorded;
}

// ── The timeline ────────────────────────────────────────────────────────────

/** The replay with its indexes, for the timeline, the cards and the tests. */
export interface CTokenFlowReplay {
  replayed: CTokenReplayed[];
  indexes: CTokenIndexes;
  /** Whether any row moved debt: else the panel draws one bar. */
  borrower: boolean;
  /** The family's brand, for the legs' price notes. */
  brand: string;
  opening?: CTokenOpening;
}

export function ctokenFlowReplay(rows: CTokenFlowRow[], o: CTokenFlowOptions): CTokenFlowReplay {
  const replayed = replayCToken(rows, o);
  return {
    replayed,
    indexes: ctokenIndexes(replayed, o),
    borrower: o.opening?.borrower ?? replayed.some((r) => r.ev.debtAfter != null),
    brand: o.vocab.brand,
    ...(o.opening ? { opening: o.opening } : {}),
  };
}

/** "5 Jul 2025": a store day's close, in words. One formatter for every note:
 *  making one per call is most of a note's cost. */
const DAY_WORDS = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
export const dayWords = (day: number): string => DAY_WORDS.format(new Date(day * 86_400_000));

/** A price in Compound's ETH years: the market's price in ETH ÷ USDC's,
 *  both from the Comptroller's oracle, each as shown. */
function ethYearsNote(symbol: string, f: { eth: number; usdcEth: number }): string {
  return `${priceText(f.eth).slice(1)} ETH (the oracle's getUnderlyingPrice for ${symbol}, in ETH) ÷ ${priceText(f.usdcEth).slice(1)} ETH (its price for USDC): the oracle priced in ETH before block 10,678,764`;
}

const oracleOf = (brand: string, symbol: string): string =>
  `${brand}'s Comptroller oracle, getUnderlyingPrice for the ${symbol} market`;

/** Why a row has no price at its own block, ahead of the price it takes. */
const noPriceWhy = (brand: string, symbol: string, why: CTokenFlowRow["noPrice"]): string =>
  why === "none"
    ? `${brand}'s oracle gave no ${symbol} price at this block`
    : why === "unread"
      ? `The ${symbol} price at this block was not read`
      : "";
const andThen = (why: string): string => (why ? `${why}: ` : "");
const onDay = (day: number | undefined): string => (day != null ? ` on ${dayWords(day)}` : "");

/** The basis a leg at the latest read's price stands on, and the family's. */
const CTOKEN_TODAY_BASIS = "the latest read's price";
const CTOKEN_BLOCK_BASIS = "each block's price";

/** A row's leg with its parts (ui-jobs 743): the market's oracle price at
 *  the row's block; else the nearest read's or the latest read's, both
 *  blocks named, the latest read's on another basis; no price at all is
 *  unpriced. */
function ctokenLeg(brand: string, r: CTokenReplayed, l: { bucket: string; amount: number }): FlowLeg {
  const oracle = oracleOf(brand, r.ev.symbol);
  const at = (b: number) => b.toLocaleString("en-US");
  const composed = r.ownPrice && r.ev.ethFactor ? ethYearsNote(r.ev.symbol, r.ev.ethFactor) : null;
  const why = andThen(noPriceWhy(brand, r.ev.symbol, r.ev.noPrice));
  const priceNote = !(r.price > 0)
    ? r.ev.noPrice === "unread"
      ? `no price: the ${r.ev.symbol} price at block ${at(r.ev.block)} was not read, nor one near it`
      : `no price: the oracle answered none for the ${r.ev.symbol} market at block ${at(r.ev.block)} or near it`
    : composed
      ? `${composed} at block ${at(r.ev.block)}`
      : r.ownPrice
        ? `${oracle} at block ${at(r.ev.block)}`
        : !r.latestRead && r.priceBlock != null
          ? `${why}${r.priceFactor ? ethYearsNote(r.ev.symbol, r.priceFactor) : oracle}, ${nearestPriceNote(r.priceBlock, r.ev.block, r.priceDay)}`
          : `${why}${oracle}, price at the latest read, ${r.priceBlock != null ? `block ${at(r.priceBlock)}` : "which names no block"}; this row is at block ${at(r.ev.block)}`;
  return flowLeg({
    bucket: l.bucket,
    amount: l.amount,
    symbol: r.ev.symbol,
    price: r.price > 0 ? r.price : null,
    block: r.ownPrice ? r.ev.block : r.priceBlock,
    priceNote,
    ...(r.latestRead ? { basis: CTOKEN_TODAY_BASIS } : {}),
    ...(ACCRUAL_KEYS.has(l.bucket) ? { accrual: true } : {}),
  });
}

/** A life as its chart reads it, from a replay of its rows or from the days a
 *  server adds up (lib/compound-v2/flow-values.ts). */
export interface CTokenLifeDays {
  /** One a day with events. */
  days: FlowDayRow[];
  buckets: FlowBucket[];
  borrower: boolean;
  indexes: CTokenIndexes;
  /** Each market as its last event left it, in the order the account entered
   *  them. */
  last: {
    market: string;
    symbol: string;
    supply: number;
    supplyIndex: number | null;
    debt: number;
    debtIndex: number;
  }[];
  /** Each market's first day, the first price read on it, and its last by day. */
  priced: Map<string, { firstDay: number; first: number | null; byDay: ReadonlyMap<number, number> }>;
  /** Unix seconds of the last event. */
  endTs: number;
  /** Each asset's underlying by symbol, for the icons. */
  addresses: Record<string, string>;
}

/** What is held and owed now per market: the live read where it states the
 *  market, the last row's balance grown by the index while the read is out,
 *  and null where the read ended without the balance. */
function nowBalances(l: CTokenLifeDays, o: CTokenFlowOptions) {
  // An account its rows leave empty is closed: nothing it holds was missed.
  const open = l.last.some((r) => r.supply > DUST || r.debt > DUST);
  const known = l.last.map((r) => {
    const { market, symbol } = r;
    const live = o.live?.[market];
    const now = (side: FlowSide, was: number, index: number | null, read: number | null | undefined) => {
      if (open && read === null) return null;
      if (!(was > DUST)) return 0;
      if (o.liveFailed) return null;
      return read && read > 0 ? read : grownAt(l.indexes, market, side, was, index, o.now);
    };
    const estimated = (read: number | null | undefined) => !(read && read > 0);
    return {
      market,
      symbol,
      supply: now("collateral", r.supply, r.supplyIndex, live?.supply),
      debt: now("debt", r.debt, r.debtIndex, live?.debt),
      estimated: { collateral: estimated(live?.supply), debt: estimated(live?.debt) },
    };
  });
  const named = new Set(l.last.map((r) => r.market));
  // A market no row names whose balance was not read.
  const others = Object.entries(open ? (o.live ?? {}) : {})
    .filter(([m, x]) => !named.has(m) && (x.supply === null || x.debt === null))
    .map(([market, x]) => ({
      market,
      symbol: x.symbol ?? market.toUpperCase(),
      supply: x.supply === null ? null : 0,
      debt: x.debt === null ? null : 0,
      estimated: { collateral: false, debt: false },
    }));
  return [...known, ...others];
}

/** The lines the account's chart draws. */
function bucketsOf(rp: CTokenFlowReplay, vocab: CTokenVocab): FlowBucket[] {
  return ctokenBucketsUsed(
    [...rp.replayed.flatMap((r) => r.legs), ...(rp.opening?.lines ?? [])].map((l) => l.bucket),
    rp.borrower,
    vocab,
  );
}

/** The lines a life's chart draws, of those its events filled. */
export function ctokenBucketsUsed(filled: Iterable<string>, borrower: boolean, vocab: CTokenVocab): FlowBucket[] {
  const used = new Set(filled);
  // The supply and withdraw lines always; the debt's four where the account
  // borrowed; every other line where a row filled it.
  const base = new Set<string>([CT.supplied, CT.withdrawn, CT.earned]);
  if (borrower) for (const k of [CT.borrowed, CT.accrued, CT.repaid]) base.add(k);
  return ctokenFlowBuckets(vocab).filter((b) => base.has(b.key) || used.has(b.key));
}

/** Each replayed row as a chart event. */
function flowRows(rp: CTokenFlowReplay): FlowEvent[] {
  return rp.replayed.map((r) => {
    const moved = { coll: false, debt: false };
    for (const l of r.legs) {
      if (ACCRUAL_KEYS.has(l.bucket)) continue;
      if (SUPPLY_KEYS.has(l.bucket)) moved.coll = true;
      else moved.debt = true;
    }
    const m = r.ev.market;
    const balances: FlowEvent["balances"] = [];
    if (r.ev.supplyAfter != null)
      balances.push({
        asset: m,
        symbol: r.ev.symbol,
        side: "collateral",
        amount: Math.max(0, r.supply),
        ...(r.supplyIndex != null ? { index: r.supplyIndex } : {}),
      });
    if (r.ev.debtAfter != null)
      balances.push({ asset: m, symbol: r.ev.symbol, side: "debt", amount: Math.max(0, r.debt), index: r.debtIndex });
    const liq = r.ev.kind === "liquidation" || r.ev.kind === "seize_liquidator" || r.ev.kind === "seize_protocol";
    // A row with no price read at its block takes the nearest priced row's
    // on its market, else today's: its figures that day rest on that price.
    const unpriced =
      r.ev.noPrice === "none"
        ? `${rp.brand}'s oracle gave no ${r.ev.symbol} price at this block`
        : r.ev.noPrice === "unread"
          ? `the ${r.ev.symbol} price at this block was not read`
          : "no price is read at this block";
    const why = r.ownPrice
      ? null
      : !r.latestRead && r.priceBlock != null
        ? `${nearestPriceNote(r.priceBlock, r.ev.block, r.priceDay)}: ${unpriced}.`
        : r.price > 0
          ? `priced at the latest read's price: ${unpriced}, nor at any row on its market.`
          : `left out of the dollar figures: ${unpriced}, nor one near it.`;
    const unsure =
      why && r.legs.length > 0 ? balances.map((b) => ({ side: b.side, why, symbol: r.ev.symbol, held: true })) : [];
    return {
      ...(unsure.length ? { unsure } : {}),
      id: r.ev.id,
      ts: r.ev.ts,
      block: r.ev.block,
      tick: liq ? "liquidation" : moved.coll && moved.debt ? "both" : moved.debt ? "debt" : "collateral",
      // Each leg the amount × the price as shown, to the cent.
      legs: r.legs.map((l) => ctokenLeg(rp.brand, r, l)),
      tx: r.ev.tx,
      countsTx: !liq && r.ev.byOwner !== false,
      ...(!liq && r.ev.byOwner === false ? { byOther: true } : {}),
      balances,
      prices: r.ownPrice && r.price > 0 ? [{ asset: m, usd: r.price }] : [],
    };
  });
}

/** The strip's marks for the rows a filter leaves: the whole history's lines,
 *  with the days, their legs and the count from those rows alone. Null when
 *  none is left. */
export function ctokenFlowMarks(
  rp: CTokenFlowReplay,
  o: Pick<CTokenFlowOptions, "vocab">,
  only: ReadonlySet<string>,
): FlowTimeline | null {
  const left = flowRows(rp).filter((r) => only.has(r.id));
  if (left.length === 0) return null;
  const buckets = bucketsOf(rp, o.vocab);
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

/** What the lines had come to before a stretch: each one's total as a leg. */
function openingLegs(o: CTokenOpening, brand: string): FlowLeg[] {
  // Each asset's price at its last event, of its markets the last to have one.
  const last = new Map<string, NonNullable<FlowLeg["last"]>>();
  const at = (m: CTokenOpening["markets"][number]) => Math.max(m.supplyTs ?? 0, m.debtTs ?? 0);
  for (const { symbol, price, own } of [...o.markets].sort((a, b) => at(a) - at(b))) {
    if (!price) continue;
    const { usd, block, factor } = price;
    const read = factor ? ethYearsNote(symbol, factor) : oracleOf(brand, symbol);
    const n = block.toLocaleString("en-US");
    last.set(symbol, {
      price: usd,
      block,
      priceNote: own?.block === block ? `${read} at block ${n}` : `${read}, price at block ${n}`,
    });
  }
  return o.lines.map(({ events, ...l }) =>
    sumLeg({
      ...l,
      sumOf: { events, which: `in ${events === 1 ? "an earlier event" : "earlier events"}`, whose: "the" },
      ...(last.has(l.symbol) ? { last: last.get(l.symbol) } : {}),
      ...(ACCRUAL_KEYS.has(l.bucket) ? { accrual: true } : {}),
    }),
  );
}

/** A stretch of the life as the event cards' ledgers read it: its events after
 *  what came before them, with no line between days. */
export function ctokenStretchTimeline(
  rp: CTokenFlowReplay,
  o: Pick<CTokenFlowOptions, "vocab" | "dailyPrices">,
): FlowTimeline {
  const buckets = bucketsOf(rp, o.vocab);
  const { opening } = rp;
  const before: FlowEvent[] = opening?.events
    ? [
        {
          id: CTOKEN_OPENING_ID,
          ts: opening.ts,
          block: 0,
          tick: "collateral",
          legs: openingLegs(opening, rp.brand),
          countsTx: false,
          balances: [],
          prices: [],
        },
      ]
    : [];
  const days = daysFromEvents(
    buckets.map((b) => b.key),
    [...before, ...flowRows(rp)],
  );
  const addresses: Record<string, string> = {};
  for (const m of [...(opening?.markets ?? []), ...rp.replayed.map((r) => r.ev)])
    if (m.underlying && !addresses[m.symbol]) addresses[m.symbol] = m.underlying;
  return {
    buckets,
    days,
    live: { collateralUsd: 0, debtUsd: 0 },
    ...(o.dailyPrices ? { dailyPrices: o.dailyPrices } : {}),
    today: (days.at(-1)?.day ?? 0) + 1,
    words: ctokenFlowWords(o.vocab, rp.borrower),
    ...(Object.keys(addresses).length > 0 ? { addresses } : {}),
  };
}

/** The account's rows as the Lifetime flows panel's timeline, in USD. Null
 *  with no rows. */
export function ctokenFlowTimeline(rows: CTokenFlowRow[], o: CTokenFlowOptions): FlowTimeline | null {
  if (rows.length === 0) return null;
  const rp = ctokenFlowReplay(rows, o);
  const { replayed } = rp;
  const buckets = bucketsOf(rp, o.vocab);
  const last = new Map<string, CTokenLifeDays["last"][number]>();
  const priced = new Map<string, { firstDay: number; first: number | null; byDay: Map<number, number> }>();
  for (const r of replayed) {
    const { market, symbol, ts } = r.ev;
    const { supply, supplyIndex, debt, debtIndex } = r;
    last.set(market, { market, symbol, supply, supplyIndex, debt, debtIndex });
    const day = Math.floor(ts / DAY_S);
    const p = priced.get(market) ?? { firstDay: day, first: null, byDay: new Map<number, number>() };
    priced.set(market, p);
    // The market opens on a price that was not read: no figure that day.
    if (!(r.price > 0) && r.ev.noPrice === "unread") p.first ??= NaN;
    if (!(r.price > 0)) continue;
    p.first ??= r.price;
    if (r.ownPrice) p.byDay.set(day, r.price);
  }
  const addresses: Record<string, string> = {};
  for (const r of rows) if (r.underlying && !addresses[r.symbol]) addresses[r.symbol] = r.underlying;
  return ctokenLifeTimeline(
    {
      days: daysFromEvents(
        buckets.map((b) => b.key),
        flowRows(rp),
      ),
      buckets,
      borrower: rp.borrower,
      indexes: rp.indexes,
      last: [...last.values()],
      priced,
      endTs: replayed[replayed.length - 1].ev.ts,
      addresses,
    },
    o,
  );
}

/** A life's days as the panel's timeline: what is held now, and each market's
 *  price and index between its events. */
export function ctokenLifeTimeline(l: CTokenLifeDays, o: CTokenFlowOptions): FlowTimeline {
  const { days, buckets, addresses } = l;
  const today = Math.floor(o.now / DAY_S);
  const held = nowBalances(l, o);
  const open = held.some((h) => h.supply == null || h.debt == null || h.supply > DUST || h.debt > DUST);
  const lastDay = Math.floor(l.endTs / DAY_S);
  const endDay = open ? Math.max(today, lastDay + 1) : lastDay + 1;

  // Prices by day: each market's reads at its blocks, the first read standing for the
  // days before it, and today's live price.
  const todayPrice = (m: string) => o.live?.[m]?.price ?? o.todayPrices?.[m] ?? null;
  const dailyPrices: Record<string, [number, number][]> = {};
  const byMarket = new Map<string, Map<number, number>>();
  for (const [m, { firstDay, first, byDay }] of l.priced) {
    const obs = new Map(byDay);
    byMarket.set(m, obs);
    // The days before a market's first read take the price its first row is
    // valued at, as its flows do.
    // (The daily store's stands before one that was not read.)
    const stored = Number.isNaN(first) && o.dailyPrices?.[m]?.some(([d, p]) => d === firstDay && p > 0);
    if (first != null && !stored && ![...obs.keys()].some((d) => d <= firstDay)) obs.set(firstDay, first);
  }
  // The daily store's prices, where the family has them: a day a row priced
  // keeps the row's (the cards and the bars agree on an event's day).
  for (const [m, obs] of byMarket) {
    const rowDays = new Set(obs.keys());
    for (const [d, p] of o.dailyPrices?.[m] ?? []) if (p > 0 && !rowDays.has(d) && d < today) obs.set(d, p);
  }
  for (const [m, obs] of byMarket) {
    const p = todayPrice(m);
    if (open && p != null && p > 0) obs.set(today, p);
    dailyPrices[m] = [...obs].sort((a, b) => a[0] - b[0]);
  }

  // Each market's indexes at each day's close, from its first row to the end.
  const indexes: FlowIndexes = { basis: "ctoken-rows", assets: {} };
  for (const m of byMarket.keys()) {
    const sKnots = l.indexes.supply.get(m) ?? [];
    const dKnots = l.indexes.debt.get(m) ?? [];
    if (sKnots.length === 0 && dKnots.length === 0) continue;
    const list: [number, number | null, number | null][] = [];
    for (let d = l.priced.get(m)!.firstDay; d <= endDay; d++) {
      const close = Math.min((d + 1) * DAY_S, o.now);
      list.push([
        d,
        indexAt(sKnots, close, l.indexes.supplyApr.get(m) ?? null),
        indexAt(dKnots, close, l.indexes.borrowApr.get(m) ?? null),
      ]);
    }
    indexes.assets[m] = list;
  }

  const assets: NonNullable<FlowTimeline["live"]["assets"]> = [];
  let collateralUsd = 0;
  let debtUsd = 0;
  // Each live figure's price row (ui-jobs 743): the live read's oracle price
  // at its block; else today's price, whose read names no block; else the
  // store's last close, its block named.
  const liveRow = (m: string) => {
    const lv = o.live?.[m];
    if (lv?.price != null && lv.price > 0)
      return livePriced(lv.price, lv.block, o.now, { source: `${o.vocab.brand}'s Comptroller oracle now` });
    const t = o.todayPrices?.[m];
    if (t != null && t > 0) return livePriced(t, null, o.now, { source: "today's price" });
    const obs = dailyPrices[m]?.at(-1);
    return obs && obs[1] > 0
      ? { day: obs[0], series: true, price: obs[1], block: o.dailyBlocks?.[m]?.[obs[0]] ?? null }
      : undefined;
  };
  // A balance the live read has not stated is the last row's, grown.
  const estimated = o.live ? "the live read states no balance for it." : "today's balance has not been read.";
  for (const h of held) {
    const p = todayPrice(h.market) ?? (dailyPrices[h.market]?.at(-1)?.[1] || 0);
    const row = p > 0 ? liveRow(h.market) : undefined;
    if (h.supply == null) assets.push(unreadToday("collateral", h.symbol));
    else if (h.supply > DUST) {
      // The amount × the price as shown, to the cent, so "Still supplied"
      // agrees with the panel's rows.
      const usd = shownUsd(h.supply, p);
      assets.push({
        side: "collateral",
        symbol: h.symbol,
        amount: h.supply,
        usd,
        ...(h.estimated.collateral ? { estimated } : {}),
        ...(row ? { priced: row } : { unpriced: true as const }),
      });
      collateralUsd += usd;
    }
    if (h.debt == null) assets.push(unreadToday("debt", h.symbol));
    else if (h.debt > DUST) {
      const usd = shownUsd(h.debt, p);
      assets.push({
        side: "debt",
        symbol: h.symbol,
        amount: h.debt,
        usd,
        ...(h.estimated.debt ? { estimated } : {}),
        ...(row ? { priced: row } : { unpriced: true as const }),
      });
      debtUsd += usd;
    }
  }
  const todayPrices: Record<string, number> = {};
  for (const m of byMarket.keys()) {
    const p = todayPrice(m) ?? dailyPrices[m]?.at(-1)?.[1];
    if (p != null && p > 0) todayPrices[m] = p;
  }

  return {
    buckets,
    days,
    live: { collateralUsd: cents(collateralUsd), debtUsd: cents(debtUsd), assets },
    todayPrices,
    dailyPrices,
    seriesCarry: true,
    // A market the store did not answer for keeps its last read between rows.
    carriedWhy: Object.fromEntries(
      [...byMarket.keys()]
        .filter((m) => !o.dailyPrices?.[m]?.length)
        .map((m) => [m, "no daily price is stored for this market, so a day between rows keeps the last row's price."]),
    ),
    indexes,
    today: open ? today : endDay,
    words: ctokenFlowWords(o.vocab, l.borrower),
    ...(Object.keys(addresses).length > 0 ? { addresses } : {}),
  };
}

/** The panel's words for a Compound V2-family account. */
export function ctokenFlowWords(v: CTokenVocab, borrower: boolean): FlowWords {
  return {
    held: "Still supplied",
    // A flow at the latest read's price stands on another basis (ctokenLeg).
    priceBasis: { collateral: CTOKEN_BLOCK_BASIS, debt: CTOKEN_BLOCK_BASIS },
    restBySide: {
      collateral: "Market move and interest since the last event",
      ...(borrower ? { debt: "Market move and interest since the last event" } : {}),
    },
    restNote: {
      collateral: `the change in each market's ${v.brand} oracle price since its flows, and the interest each supply earned since its market's last event`,
      debt: `the change in each borrowed asset's ${v.brand} oracle price since its flows, and the interest each borrow built since its market's last event`,
    },
    basis: {
      collateral: `Each flow is valued at ${v.brand}'s oracle price for its market at its block.`,
      debt: `Each flow is valued at ${v.brand}'s oracle price for its market at its block.`,
    },
    heldBasis: {
      collateral: `each market's supply after its last event by then, grown by the exchange rate (in a straight line between the rows that state it, then to today's), at the price of its latest priced event.`,
      debt: `each market's debt after its last event by then, grown as the debt grew until the market's next event (after the last, to today's live read), at the price of its latest priced event.`,
    },
    linePrices: `at each market's oracle price of its latest priced event, with the balances grown by their markets' interest since the last event`,
    moment: {
      noPrice: {
        collateral: `No ${v.brand} oracle price is recorded for this day, so each market is stated in tokens.`,
        debt: `No ${v.brand} oracle price is recorded for this day, so each market is stated in tokens.`,
      },
      notes: [],
    },
  };
}

// ── The cards ───────────────────────────────────────────────────────────────

/** The rows as the event cards' sums read them (lib/shared/flow-focus.ts):
 *  each row's legs in USD at the row's price and in tokens, ascending; the
 *  interest legs are accruals, not the event's act. */
export function ctokenFocusEvents(rp: CTokenFlowReplay): FocusEvent[] {
  const own = rp.replayed.map((r) => ({
    id: r.ev.id,
    ts: r.ev.ts,
    ...(r.ev.tx ? { tx: r.ev.tx } : {}),
    legs: r.legs.map((l) => ctokenLeg(rp.brand, r, l)),
  }));
  const { opening } = rp;
  return opening?.events
    ? [{ id: CTOKEN_OPENING_ID, ts: opening.ts, legs: openingLegs(opening, rp.brand) }, ...own]
    : own;
}

/** The account once an event's transaction had run, by side: each asset in
 *  tokens (the markets the transaction touched as their rows recorded them,
 *  the others grown by their index to the block) and at the price then, the
 *  side's USD, and whether the transaction moved the side. */
export interface CTokenEventState {
  balances: Record<FlowSide, AssetBalance[]>;
  held: Record<FlowSide, number | null>;
  heldBefore: Record<FlowSide, number | null>;
  moved: Record<FlowSide, boolean>;
}

/** The states by event id. */
export interface CTokenEventStates {
  get(id: string): CTokenEventState | undefined;
}

/** What the last entry at or before transaction `t` recorded. */
function latestBy<T extends { t: number }>(list: T[], t: number): T | undefined {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  return list[lo - 1];
}

/** One pass keeps each market's recorded balances and prices by transaction.
 *  A state is worked out when an event of its transaction is first asked for,
 *  from those lists alone, so the order of asking changes nothing. */
export function ctokenEventStates(
  rp: CTokenFlowReplay,
  o: Pick<CTokenFlowOptions, "todayPrices" | "live" | "dailyPrices" | "dailyBlocks">,
): CTokenEventStates {
  const { replayed, indexes } = rp;
  // Each transaction's first and last row, and the transaction of each event.
  const txs: { from: number; to: number; state?: CTokenEventState }[] = [];
  const txOf = new Map<string, number>();
  // Per market, in the order the account entered them: the balance each side
  // recorded and its index, and the prices read (and their days).
  type Balance = { t: number; s: number; sIdx: number | null; d: number; dIdx: number };
  const rec = new Map<string, { symbol: string; list: Balance[] }>();
  type Read = { usd: number; block: number | null; factor?: { eth: number; usdcEth: number }; day?: number };
  const prices = new Map<string, (Read & { t: number; day: number })[]>();
  const firstPrice = new Map<string, Read & { on: number }>();
  // Why a transaction's row has no price of its own, by transaction and market.
  const noPrice = new Map<string, CTokenFlowRow["noPrice"]>();
  // The markets with a price that was not read: near prices alone value them.
  const missed = new Set(replayed.filter((r) => r.ev.noPrice === "unread").map((r) => r.ev.market));
  const { opening } = rp;
  if (opening?.events) {
    txs.push({ from: 0, to: -1 });
    txOf.set(CTOKEN_OPENING_ID, 0);
  }
  for (const m of opening?.markets ?? []) {
    rec.set(m.market, {
      symbol: m.symbol,
      list: [{ t: 0, s: m.supply, sIdx: m.supplyIndex, d: m.debt, dIdx: m.debtIndex }],
    });
    if (m.own) prices.set(m.market, [{ ...m.own, t: 0, day: Math.floor(m.own.ts / DAY_S) }]);
    if (m.price) firstPrice.set(m.market, { ...m.price, on: Math.max(m.supplyTs ?? 0, m.debtTs ?? 0) });
  }
  for (const r of replayed)
    if (r.price > 0 && !firstPrice.has(r.ev.market))
      firstPrice.set(r.ev.market, {
        usd: r.price,
        block: r.ownPrice ? r.ev.block : r.priceBlock,
        ...(r.ownPrice && r.ev.ethFactor ? { factor: r.ev.ethFactor } : r.priceFactor ? { factor: r.priceFactor } : {}),
        ...(r.priceDay != null ? { day: r.priceDay } : {}),
        on: r.ev.ts,
      });
  // A market the transaction left alone takes the newer of its latest row's
  // price and the daily store's for the event's day, as the bars do that day.
  const storeAt = (m: string, day: number): { usd: number; day: number } | null => {
    const obs = o.dailyPrices?.[m];
    if (!obs || obs.length === 0 || obs[0][0] > day) return null;
    let lo = 0;
    let hi = obs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (obs[mid][0] <= day) lo = mid;
      else hi = mid - 1;
    }
    return obs[lo][1] > 0 ? { usd: obs[lo][1], day: obs[lo][0] } : null;
  };
  // The price, and the words naming it with its block (ui-jobs 743).
  const oracle = (sym: string) => oracleOf(rp.brand, sym);
  // Each block's number printed once: every balance names the event's.
  const printed = new Map<number, string>();
  const n = (b: number): string => {
    const was = printed.get(b);
    if (was !== undefined) return was;
    const text = b.toLocaleString("en-US");
    printed.set(b, text);
    return text;
  };
  const priceOf = (
    m: string,
    t: number,
    day: number,
    sym: string,
    at: number | null,
    ts: number,
  ): { usd: number; block: number | null; note: string; day?: number } | null => {
    const row = latestBy(prices.get(m) ?? [], t);
    const reason = noPrice.get(`${t}|${m}`);
    const why = andThen(noPriceWhy(rp.brand, sym, reason));
    const here = at != null ? `; this event is at block ${n(at)}` : "";
    const store = storeAt(m, day);
    if (store && (!row || store.day > row.day)) {
      const b = o.dailyBlocks?.[m]?.[store.day] ?? null;
      return {
        usd: store.usd,
        block: b,
        day: store.day,
        note: `${why}${oracle(sym)}, ${b != null ? `price at block ${n(b)}` : "a block the daily store's route does not name"}, the close of ${dayWords(store.day)}${here}`,
      };
    }
    const first = firstPrice.get(m);
    if (missed.has(m) && !near(row ? row.day * DAY_S : (first?.on ?? -Infinity), ts)) return null;
    const from = row ?? first;
    if (from)
      return {
        usd: from.usd,
        block: from.block,
        ...(row ? { day: row.day } : {}),
        note:
          at != null && from.block === at
            ? `${from.factor ? ethYearsNote(sym, from.factor) : oracle(sym)} at block ${n(at)}`
            : `${why}${from.factor ? ethYearsNote(sym, from.factor) : oracle(sym)}, ${from.block != null ? `price at block ${n(from.block)}${onDay(reason ? from.day : undefined)}` : "a price at a block this read does not name"}, the nearest read on this market${here}`,
      };
    // The latest read: its block where the live read names one.
    const lv = o.live?.[m];
    const today = lv?.price ?? o.todayPrices?.[m] ?? null;
    const tb = lv?.price != null ? (lv.block ?? null) : null;
    return today != null
      ? {
          usd: today,
          block: tb,
          note: `${why}${oracle(sym)}, price at the latest read, ${tb != null ? `block ${n(tb)}` : "which names no block"}${here}`,
        }
      : null;
  };
  for (let i = 0; i < replayed.length; i++) {
    const r = replayed[i];
    const tx = r.ev.tx ?? r.ev.id;
    const prev = i > 0 ? (replayed[i - 1].ev.tx ?? replayed[i - 1].ev.id) : null;
    if (tx === prev) txs[txs.length - 1].to = i;
    else txs.push({ from: i, to: i });
    const t = txs.length - 1;
    txOf.set(r.ev.id, t);
    if (r.ev.noPrice && !r.ownPrice) noPrice.set(`${t}|${r.ev.market}`, r.ev.noPrice);
    const market = rec.get(r.ev.market) ?? { symbol: r.ev.symbol, list: [] };
    rec.set(r.ev.market, market);
    const cur = { ...(market.list.at(-1) ?? { s: 0, sIdx: null, d: 0, dIdx: 1 }), t };
    if (r.ev.supplyAfter != null) {
      cur.s = r.supply;
      cur.sIdx = r.supplyIndex;
    }
    if (r.ev.debtAfter != null) {
      cur.d = r.debt;
      cur.dIdx = r.debtIndex;
    }
    market.list.push(cur);
    if (r.ownPrice && r.price > 0) {
      const read = prices.get(r.ev.market) ?? [];
      prices.set(r.ev.market, read);
      read.push({
        t,
        usd: r.price,
        day: Math.floor(r.ev.ts / DAY_S),
        block: r.ev.block,
        ...(r.ev.ethFactor ? { factor: r.ev.ethFactor } : {}),
      });
    }
  }
  const stateAfter = (t: number): CTokenEventState => {
    const { from, to } = txs[t];
    // Before the transaction: each touched market's balance before its first
    // row in it (interest to the block included).
    const before = new Map<string, { s: number | null; d: number | null }>();
    const moved = { collateral: false, debt: false };
    for (let k = from; k <= to; k++) {
      const r = replayed[k];
      const b = before.get(r.ev.market) ?? { s: null, d: null };
      if (r.ev.supplyBefore != null && b.s == null) b.s = r.ev.supplyBefore;
      if (r.ev.debtBefore != null && b.d == null) b.d = r.ev.debtBefore;
      before.set(r.ev.market, b);
      for (const l of r.legs) {
        if (ACCRUAL_KEYS.has(l.bucket)) continue;
        if (SUPPLY_KEYS.has(l.bucket)) moved.collateral = true;
        else moved.debt = true;
      }
    }
    // The opening is no event: it stands at its last one's second.
    const ts = replayed[to]?.ev.ts ?? opening!.ts;
    const block = replayed[to]?.ev.block ?? null;
    const day = Math.floor(ts / DAY_S);
    const bySym: Record<FlowSide, Map<string, AssetBalance>> = { collateral: new Map(), debt: new Map() };
    const usd: Record<FlowSide, number | null> = { collateral: 0, debt: 0 };
    const usdBefore: Record<FlowSide, number | null> = { collateral: 0, debt: 0 };
    for (const [m, { symbol, list }] of rec) {
      const c = latestBy(list, t);
      if (!c) continue;
      const pr = priceOf(m, t, day, symbol, block, ts);
      const p = pr?.usd ?? null;
      const touched = before.get(m);
      // A side the transaction moved stands as its rows recorded it; one it
      // left alone, grown by its index to the block, the same before and after.
      const pair = (prior: number | null | undefined, recorded: number, side: FlowSide, idx: number | null) => {
        const after = prior != null ? recorded : grownAt(indexes, m, side, recorded, idx, ts);
        return [side, after, prior ?? after, prior == null && after > recorded] as [FlowSide, number, number, boolean];
      };
      const sides = [pair(touched?.s, c.s, "collateral", c.sIdx), pair(touched?.d, c.d, "debt", c.dIdx)];
      for (const [side, after, prior, grown] of sides) {
        if (!(after > DUST) && !(prior > DUST)) continue;
        const b = bySym[side].get(symbol) ?? {
          symbol,
          amount: 0,
          before: 0,
          price: p,
          ...(pr ? { block: pr.block, priceNote: pr.note } : missed.has(m) ? { unread: true as const } : {}),
          ...(pr?.day != null && day - pr.day > STALE_DAYS ? { pricedAt: pr.day * DAY_S } : {}),
        };
        if (grown) b.grown = true;
        b.amount += Math.max(0, after);
        b.before += Math.max(0, prior);
        if (b.price == null && pr) {
          b.price = pr.usd;
          b.block = pr.block;
          b.priceNote = pr.note;
          delete b.unread;
        }
        bySym[side].set(symbol, b);
        const add = (into: Record<FlowSide, number | null>, v: number) => {
          if (v <= DUST) return;
          into[side] = p == null || into[side] == null ? null : cents((into[side] as number) + shownUsd(v, p));
        };
        add(usd, after);
        add(usdBefore, prior);
      }
    }
    return {
      balances: { collateral: [...bySym.collateral.values()], debt: [...bySym.debt.values()] },
      held: usd,
      heldBefore: usdBefore,
      moved,
    };
  };
  return {
    get(id) {
      const t = txOf.get(id);
      return t == null ? undefined : (txs[t].state ??= stateAfter(t));
    },
  };
}

/** How many rows with a flow took the nearest priced row's price (or
 *  today's), how many their own block's, and how many none, theirs not read. */
export function ctokenPricing(rp: CTokenFlowReplay): { own: number; nearest: number; none: number } {
  let own = 0;
  let nearest = 0;
  let none = 0;
  for (const r of rp.replayed) {
    if (!r.legs.some((l) => !ACCRUAL_KEYS.has(l.bucket))) continue;
    if (r.ownPrice) own++;
    else if (r.ev.noPrice === "unread" && !(r.price > 0)) none++;
    else nearest++;
  }
  return { own, nearest, none };
}

/** The leg's sign in its side's sum: an outflow subtracts. */
export const ctokenLegSign = (bucket: string): 1 | -1 => (OUT_KEYS.has(bucket) ? -1 : 1);
export const isCTokenSupplyBucket = (bucket: string): boolean => SUPPLY_KEYS.has(bucket);
