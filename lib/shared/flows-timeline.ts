// Lifetime flows over time — the protocol-neutral contract behind the date
// scrubber (components/shared/lifetime-flows-scrubber.tsx, rails-ops
// reference/lifetime-flows-scrubber.md).
// ----------------------------------------------------------------------------
// An adapter hands in one row per active UTC day: the running USD per lifetime
// bucket after the day's last event (each flow valued at the oracle price at
// its block, the tower's rule), the token balances the day's events left, and
// the prices they carried. The scrubber steps by day and a day's state is its
// last event's, so day rows are exact. `daysFromEvents` builds them from a
// page's events; the Aave V3 route (/api/aave-v3/flows/daily) serves them.
//
// Everything the view draws at a date is `stateAt(model, stop)`: a pure
// function of the rows, the prices and the live totals, with no DOM and no
// fetch, so it is tested offline (scripts/verify/verify-lifetime-flows-state.ts).
//
// Prices between events. With a daily series (`dailyPrices`: the last oracle
// price recorded on or before each day's end), a held asset is valued at its
// day's price, or the last one before it where the series records none. Without
// one, an asset keeps the price its last event carried. A price more than
// `NEAR_DAYS` old is marked. Nothing is interpolated.
//
// Balances between events. Where the timeline carries the reserves' indexes
// (`indexes`: the Aave family's route), a balance on a day after the event
// that recorded it is grown by interest: recorded × the index at the day's
// close ÷ the index at that event, the chain's balance that day. Without them
// it stays as the event recorded it.

import type { FlowNouns } from "./flow-notes";
import type { UnreadToken } from "@/lib/shared/types/event-shape";
import { NEAR_DAYS, smallWithout } from "@/lib/shared/near-price";
import type { LineSpan } from "@/lib/shared/sum-receipt";
import type { LevelReads } from "@/lib/shared/level-reads";
import type { DayObs, PriceMarks, PriceSeries, PriceStands } from "@/lib/shared/price-series";
import type { LeftOut } from "@/lib/shared/flows-sum";
import type { FlowChange } from "@/lib/shared/flows-changes";
import { dayMarks, tickRank, type MarkKind } from "@/lib/shared/flow-marks";
import type { ProtocolActivity } from "@/lib/shared/flows-pace";
import { formatCompactUsd } from "@/lib/shared/format-compact";
import { centsOf, faceAmount, shownPrice, shownUsd } from "@/lib/shared/shown-usd";
import { numberText } from "@/lib/utils/format";

export type FlowSide = "collateral" | "debt";

/** How an outflow's hatch reads: an owner's own exit, a liquidation, or
 *  another party's redemption. */
export type FlowTone = "exit" | "liquidation" | "redemption";

/** One lifetime bucket, as the adapter names it. The view draws the buckets
 *  in the order given. */
export interface FlowBucket {
  key: string;
  label: string;
  /** The timeline's name for the event that fills it ("Supply"), for the
   *  event pips' tips. */
  event?: string;
  /** Whether the scrubber's bars count the line (lib/shared/flow-bars.ts): an
   *  act that moved the position, or an amount that builds between events
   *  (interest, a fee by time). Stated where `event` is empty; else a
   *  movement. */
  flow?: "movement" | "interest";
  /** The line builds between the position's events, on a line the bars count
   *  as a movement: its receipt says so. */
  builds?: true;
  side: FlowSide;
  dir: "in" | "out";
  /** Outflows: the hatch. Default "exit". */
  tone?: FlowTone;
  /** Buckets sharing a link are one on-chain act seen from both sides (a
   *  repay with collateral, a liquidation): hovering one highlights all. */
  link?: string;
  /** The pattern that tells this line from the side's others
   *  (standards/lexicon.md, lifetime bars' fills). An outflow's is a hatch
   *  (default "reverse"); an inflow's a texture over the side's faded hue
   *  (none: the faded hue alone). No two lines of a side share a fill. */
  hatch?: FlowHatch;
  /** The ledger row's name, where it is not the label (a redemption-toned
   *  line reads "Redeemed" there by default): an f(x) rebalance's. */
  ledgerLabel?: string;
  /** An inflow's word in the Totals, where its label does not give it
   *  (lib/shared/came-in-words.ts). */
  totalWord?: string;
  /** What an inflow is called beside the acts ("with stability fees"), where
   *  its label does not read as that. */
  totalWith?: string;
}

/** The outflow hatches: reverse diagonal (a withdrawal or repayment), cross
 *  (withdrawn and swapped), vertical (swapped within the position), dots (sent
 *  to another account), horizontal (the two sides of a repay with collateral),
 *  zigzag (a repay made with aTokens), forward diagonal (a liquidation or a
 *  redemption, in its tone's hue). Dashes are interest, or another amount
 *  that builds between events, on either side of the bar. The inflow
 *  textures: grid (received by transfer), checker (swapped in), rings (what
 *  was held when the window opens). */
export type FlowHatch =
  | "reverse"
  | "cross"
  | "vertical"
  | "dots"
  | "horizontal"
  | "dashes"
  | "zigzag"
  | "forward"
  | "grid"
  | "checker"
  | "rings";

/** A flow leg as a ledger reads it (ui-jobs 743): its amount, its price as
 *  shown with the block it stands at and where it comes from, and its
 *  dollars, the product of the two as shown to the cent (`shownUsd`). A leg
 *  with no price at its block carries `price: null` and `usd: null`: it
 *  is unpriced, never $0. A leg with no `price` key is a raw leg a family
 *  has not yet given its parts; its `usd` is read as before. */
export interface FlowLeg {
  bucket: string;
  usd: number | null;
  symbol?: string;
  /** The token's contract, lowercased, where the family's events name it (the
   *  Aave family): two tokens can share a symbol, and one can have none. */
  address?: string;
  /** The market's name, where the position has held the asset in several. */
  market?: string;
  amount?: number;
  /** The token's decimals were not read: the leg has no amount and no dollars. */
  unread?: UnreadToken;
  /** USD per token as shown (`shownPrice`); null where the leg has none. */
  price?: number | null;
  /** The block the price stands at, where the read names one. */
  block?: number | null;
  /** Where the price comes from, in the family's words (its price-notes). */
  priceNote?: string;
  /** A $1 face the protocol defines, not a read. */
  face?: boolean;
  /** The price's basis where a family has two (an oracle's min or anchor
   *  leg, another day's close): a Market move compares values on one basis
   *  only. Unset is the family's one basis. */
  basis?: string;
  /** Unix seconds of the leg's event, and its id (set by the day rows). */
  ts?: number;
  event?: string;
  /** A Liquity Trove's interest since its last event, not the event's act. */
  accrual?: boolean;
  /** The leg's dollars are a figure the chain states (a Comet absorb's
   *  usdValue), to the cent, with no price: `price` is null, `usd` that
   *  figure, `priceNote` names it. */
  stated?: true;
  /** How many of the events the leg stands for have no price, nor one near
   *  them: a total leaves their dollars out and says so (`leftOutWords`), and is
   *  no figure where it leaves out all. */
  leftOut?: number;
  /** On a leg that stands for several: the price of the asset's last one. */
  last?: { price: number; block: number; priceNote: string };
  /** The leg stands for this many events of one asset: which, in words after
   *  the asset ("on 4 Jul 2022"), and what the total is of ("the day's"). */
  sumOf?: { events: number; which: string; whose: string };
}

/** Several events' flow of one asset on a line, as a server adds it up: their
 *  tokens and their dollars, each at the price of its block; `usd` null where
 *  one has no price. */
export function sumLeg(
  o: Pick<FlowLeg, "bucket" | "usd" | "accrual" | "last" | "leftOut" | "market"> & {
    symbol: string;
    amount: number;
    sumOf: NonNullable<FlowLeg["sumOf"]>;
  },
): FlowLeg {
  const { events } = o.sumOf;
  return {
    ...o,
    price: null,
    block: null,
    priceNote: `${
      events === 1
        ? "one event, at the price at its block"
        : `the total of ${events.toLocaleString("en-US")} events, each at the price at its block`
    }${o.leftOut ? "; those with no price are left out" : ""}`,
    ...(o.usd != null ? { stated: true as const } : {}),
  };
}

/** A leg that carries its parts: the price as shown, and its dollars the
 *  product of the shown amount and price, to the cent; unpriced where no
 *  price stands at its block. */
export function flowLeg(o: {
  bucket: string;
  amount: number;
  symbol: string;
  price: number | null | undefined;
  block?: number | null;
  priceNote: string;
  face?: boolean;
  basis?: string;
  accrual?: boolean;
  leftOut?: number;
}): FlowLeg & { amount: number; symbol: string; price: number | null } {
  const priced = o.price != null && Number.isFinite(o.price) && o.price > 0;
  const price = priced ? shownPrice(o.price as number) : null;
  return {
    bucket: o.bucket,
    amount: o.amount,
    symbol: o.symbol,
    price,
    usd: price == null ? null : shownUsd(o.amount, price),
    block: o.block ?? null,
    priceNote: o.priceNote,
    ...(o.face ? { face: true } : {}),
    ...(o.basis ? { basis: o.basis } : {}),
    ...(o.accrual ? { accrual: true } : {}),
    ...(o.leftOut ? { leftOut: o.leftOut } : {}),
  };
}

/** Whether a leg carries its parts (`flowLeg`), not a raw figure. */
export const hasParts = (l: Pick<FlowLeg, "price">): boolean => l.price !== undefined;

/** Whether a leg leaves its line with no figure: it has no dollars, and no
 *  total can leave it out. */
export const isGap = (l: Pick<FlowLeg, "usd" | "leftOut">): boolean => l.usd == null && !l.leftOut;

export const symbolsOf = (legs: readonly FlowLeg[]): string[] => [
  ...new Set(legs.flatMap((l) => (l.symbol ? [l.symbol] : []))),
];

/** A sum of cents, kept to the cent. */
export const addCents = (a: number, b: number): number => centsOf(a + b);

/** A leg counted at its token's $1 face: its dollars are its tokens. */
export const atFace = (l: Pick<FlowLeg, "face" | "price" | "amount">): l is typeof l & { amount: number } =>
  !!l.face && l.price === 1 && l.amount != null;

/** A running total with a leg's dollars added (ui-jobs 1216). A leg at a $1
 *  face adds its tokens unrounded, so its line rounds once, where it is drawn;
 *  a leg at a price adds its cents; a raw leg its figure. */
export const addLeg = (sum: number, l: Pick<FlowLeg, "face" | "price" | "amount" | "usd">, sign: 1 | -1 = 1): number =>
  atFace(l) ? sum + sign * l.amount : hasParts(l) ? addCents(sum, sign * (l.usd ?? 0)) : sum + sign * (l.usd ?? 0);

/** Several legs' dollars as their line draws them, to the cent. */
export const legsUsd = (legs: readonly FlowLeg[]): number => centsOf(legs.reduce((a, l) => addLeg(a, l), 0));

export interface FlowEvent {
  id: string;
  /** Unix seconds. */
  ts: number;
  block: number;
  /** What the event was, for the tick strip under the slider: the side it
   *  moved, or a liquidation, a redemption, another change the owner did not
   *  make ("caution": a force repay, a tick rebalance), or a rate change set by
   *  a delegate or batch manager ("rate-delegate") or by the owner
   *  ("rate-owner"). A day draws its strongest (`tickRank`). */
  tick: FlowTick;
  /** Another account acted on the position (a keeper's repay, a transfer
   *  received): the family's row names a sender or caller other than the
   *  owner, as the card's spine judges it. The events row draws the day's
   *  movement as the external act's pink diamond. Unset where the row does
   *  not say. */
  byOther?: boolean;
  /** What the event adds to each bucket, in USD, and the asset it moved:
   *  a leg with its parts (`flowLeg`), or a raw figure. */
  legs: FlowLeg[];
  /** The transaction, and whether the position card counts it (false: a
   *  liquidation or a transfer). Default counted. */
  tx?: string;
  countsTx?: boolean;
  /** Token balances after the event, for the assets it touched; `index` is
   *  the side's reserve index at the event, where the timeline carries indexes.
   *  `unread`: the balance is not known after the event, and why, as a
   *  sentence: its side has no figure until an event states it. */
  balances: { asset: string; symbol: string; side: FlowSide; amount: number; index?: number; unread?: string }[];
  /** Prices the event carries, USD per token at its block. */
  prices: { asset: string; usd: number }[];
  /** Where the event's figures rest on something the page could not read: a
   *  leg valued without its block's price, or a balance not read at the
   *  block. `held`: the day's held or owed figure rests on it too (the line
   *  is dashed into that day's point); else only the flows (the bars). */
  unsure?: FlowUnsure[];
}

/** A figure the panel draws without its price or its read, and why, in the
 *  words the line's tip and the headline's mark state (rails-ops
 *  reference/lifetime-flows-scrubber.md, "Incomplete stretches"). */
export interface FlowUnsure {
  side: FlowSide;
  why: string;
  /** The asset the reason is about, where a family names several with one
   *  reason: the words then read "WETH and USDC " + `why`. */
  symbol?: string;
  held?: boolean;
  /** The held figure rests on it until the next day with events (a balance
   *  the row did not state, which the next row settles). */
  untilNext?: boolean;
  /** What the side's figure leaves out, in words that open after "without":
   *  the bar and the place line name it, and the receipt gives `why`. */
  leaves?: string;
}

/** What a side's figure leaves out on a day, and why. */
export type FlowLeaves = { what: string; why: string };

/** Why a side's figure is not complete, on a day the model holds. */
export type FlowReason = Pick<FlowUnsure, "side" | "why" | "symbol" | "leaves">;

export interface FlowLive {
  /** What the position holds and owes now, valued as the Lifetime flows
   *  ledger values them. */
  collateralUsd: number;
  debtUsd: number;
  /** The interest earned now, for a bar that names its balancing item with
   *  `words.rest`: at the live stop that item states this figure. */
  collateralInterestUsd?: number | null;
  /** Each asset held and owed now, as the ledger values it, for the zoom
   *  view; absent, the last day's balances at today's prices. Each priced
   *  asset carries `priced` (`livePriced`): a model in dollars states its
   *  live total as these rows' shown products, to the cent (ui-jobs 743). */
  assets?: FlowAssetHeld[];
  /** What the live read has at zero though the last event left a balance. */
  gone?: { side: FlowSide; symbol: string }[];
  /** Flows a live read states that no event has recorded yet, added to their
   *  buckets at the live stop only (a Liquity Trove's pending redistribution
   *  and batch fee, from getLatestTroveData). With no price, `usd` is null and
   *  its bucket draws no figure there. */
  pending?: { bucket: string; symbol: string; usd: number | null }[];
  /** Where `pending` comes from, for its receipt's row: the block it was read
   *  at, or how it is worked out in words; and the price it is valued at
   *  where that is not today's. */
  pendingFrom?: { block?: number | null; how?: string; price?: string };
  /** The held assets whose last price is over 7 days old today: with no price of
   *  today's, they have none. */
  old?: string[];
  /** On a model in a token's units: why a figure of today's is not complete. */
  unsure?: FlowReason[];
}

/** One asset held or owed at a stop. */
export interface FlowAssetHeld {
  side: FlowSide;
  symbol: string;
  /** The asset's key in the timeline (its address, where the family keys by
   *  address), on a past stop's rows. */
  asset?: string;
  /** Token units, where known. */
  amount: number | null;
  usd: number;
  /** Where the model values it on a past day: the UTC day (days since the
   *  epoch) its price was recorded, and whether a daily series recorded it
   *  (else an event's block). */
  priced?: {
    day: number;
    series: boolean;
    /** The price as the model values the asset at (USD per token), and the
     *  block it was read at; null where the store's route names none
     *  (ui-jobs 743). */
    price?: number;
    block?: number | null;
    /** A side counted at its $1 face (`FlowMomentWords.face`): `price` is
     *  the interest built on the recorded balance since its event, and the
     *  figure is that debt at $1, to the cent. */
    face?: true;
    /** A face factor's note: where its rate comes from, in the family's
     *  words (`FlowTimeline.factorNotes`). */
    factorNote?: string;
    /** The live stop's price (`livePriced`): its source and block in words. */
    live?: string;
    /** The block the live balance stands at, where it differs from the
     *  price's: both named, not complete. */
    balanceBlock?: number | null;
    /** A price carried from an earlier read to the live stop: not complete. */
    carried?: true;
  };
  /** No price stands for the asset on that day: the side's figure has none. */
  unpriced?: true;
  /** The side's figure stands without it (`SmallHeld`). */
  without?: true;
  /** A balance the live read left out (`unreadToday`), at the live stop and on
   *  each day after its side's last event; or one no event has stated since
   *  (`FlowEvent.balances`), with its sentence. */
  unread?: true;
  unreadWhy?: string;
  /** At the live stop, a balance no live read states: why, in words that open
   *  after the asset's name. */
  estimated?: string;
  /** Grown by interest since the event that recorded it (`FlowIndexes`):
   *  `amount` is `recorded` × `index` ÷ `anchor`. */
  grown?: FlowGrowth;
}

/** Collateral a side's figure stands without (`smallWithout`, near-price.ts):
 *  listed with its amount and no dollars. */
export interface SmallHeld extends FlowAssetHeld {
  amount: number;
  unpriced: true;
  without: true;
}

/** How a balance between events was grown by interest. */
export interface FlowGrowth {
  /** The balance its last event recorded, and that event's UTC day. */
  recorded: number;
  recordedDay: number;
  /** The side's index at that event and at the close of `indexDay`. */
  anchor: number;
  index: number;
  indexDay: number;
  /** Where the index comes from (`FlowIndexes.basis`). */
  basis: FlowIndexes["basis"];
}

/** The reserves' indexes at each held day's close, per asset: [UTC day,
 *  supply index, borrow index] (the Aave family's route). The Aave V3 Pool
 *  family's from its ReserveDataUpdated logs (liquidityIndex,
 *  variableBorrowIndex); Aave V4's from the hub (share price, drawn index);
 *  a Comet's base supply and borrow index as the account's rows imply them
 *  (lib/compound/flows.ts); a Compound V2-family account's from its rows (the
 *  exchange rate, and the debt's growth between rows: lib/shared/ctoken-flows.ts);
 *  a Fluid position's exchange prices as its rows imply them (lib/fluid/flows.ts);
 *  a Dolomite market's supply and borrow index as the account's rows state
 *  them (lib/dolomite/flows.ts); a LlamaLend position's debt growth as its
 *  rows imply it (lib/llamalend/flows.ts); an Aave V3 Pool account on Base
 *  as its rows imply it (lib/aave-v3-base/flows.ts); a Polaris CDP's
 *  collateral and debt in a straight line from each row to what the next
 *  wrote in (lib/polaris/flows.ts). */
export interface FlowIndexes {
  basis:
    | "reserve-data"
    | "hub-state"
    | "comet"
    | "ctoken-rows"
    | "fluid-rows"
    | "dolomite-rows"
    | "llamalend-rows"
    | "aave-rows"
    | "polaris-rows";
  assets: Record<string, [day: number, supply: number | null, borrow: number | null][]>;
}

/** The side's index for `asset` at the close of `day`, or of the last day
 *  before it that has one; null where none is at or before it. */
export function indexAt(
  indexes: FlowIndexes,
  asset: string,
  side: FlowSide,
  day: number,
): { index: number; day: number } | null {
  const rows = indexes.assets[asset];
  if (!rows || rows.length === 0) return null;
  let lo = 0;
  let hi = rows.length - 1;
  let hit = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid][0] <= day) {
      hit = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  for (let i = hit; i >= 0; i--) {
    const v = rows[i][side === "collateral" ? 1 : 2];
    if (v != null && v > 0) return { index: v, day: rows[i][0] };
  }
  return null;
}

/** A balance recorded on `recordedDay` (with the side's index then) at the
 *  close of `day`: grown by the index where both are known and the index read
 *  is after the event's day; otherwise as recorded. */
export function grownBalance(
  indexes: FlowIndexes | undefined,
  asset: string,
  side: FlowSide,
  recorded: number,
  recordedDay: number,
  anchor: number | undefined,
  day: number,
): { amount: number; grown?: FlowGrowth } {
  if (!indexes || !(recorded > 0) || !(anchor != null && anchor > 0) || day <= recordedDay) return { amount: recorded };
  const at = indexAt(indexes, asset, side, day);
  if (!at || at.day <= recordedDay) return { amount: recorded };
  return {
    amount: (recorded * at.index) / anchor,
    grown: { recorded, recordedDay, anchor, index: at.index, indexDay: at.day, basis: indexes.basis },
  };
}

export type FlowTick =
  | "collateral"
  | "debt"
  | "both"
  | "liquidation"
  | "redemption"
  | "caution"
  | "rate-delegate"
  | "rate-owner";
export { tickRank };

/** A rate change's words in the tick's tip. */
const RATE_WORD = { "rate-delegate": "Rate set by the delegate", "rate-owner": "Rate change" } as const;

/** One active UTC day: the position after the day's last event. */
export interface FlowDayRow {
  /** The day's events whose legs carry no parts, by `bucket` and by
   *  `bucket|symbol`: their count and dates, for the lines' receipts. */
  plain?: Record<string, { events: number; first: number; last: number }>;
  /** UTC day number (unix seconds / 86400). */
  day: number;
  /** Events on or before this day. */
  events: number;
  /** The day's strongest event for the tick strip (`tickRank`). */
  tick: FlowEvent["tick"];
  /** The day's rate changes, which move no bucket, for the tick's words. */
  rates?: ("rate-delegate" | "rate-owner")[];
  /** A movement that day was another account's act (`FlowEvent.byOther`). */
  byOther?: true;
  /** Running USD per bucket after the day. */
  cum: Record<string, number>;
  /** Balances the day's events stated, after its last event. */
  balances: FlowEvent["balances"];
  /** Each asset's last at-block price that day, with its block time and
   *  block. */
  prices: { asset: string; usd: number; ts: number; block?: number }[];
  /** Transactions on or before this day (the position card's count). */
  txs?: number;
  /** The running USD per bucket and symbol, for the cells the day moved. */
  cumAsset?: { bucket: string; symbol: string; usd: number }[];
  /** The day's events' figures that rest on something not read (`FlowEvent.unsure`). */
  unsure?: FlowUnsure[];
  /** The day's legs that carry their parts, for the receipts; unset on rows
   *  a server serves, which carry no legs. */
  legs?: FlowLeg[];
  /** The most the collateral was worth after any of the day's events, each
   *  balance at the last price an event carried, where every held collateral
   *  asset had one (`daysFromEvents`). Unset, the model takes the day's
   *  collateral inflow over its events as the least the day's high was. */
  collateralHigh?: number;
  /** The held assets for want of whose price a server gives the day no high. */
  noHigh?: string[];
  /** The day's events with no price within 7 days, which `cum` leaves out, on rows
   *  a server serves. */
  leftOut?: { bucket: string; symbol: string; events: number }[];
  /** The day's events in order. Unset on rows a server
   *  serves. */
  acts?: FlowEvent[];
  /** The day's movements in and out by side, where a server counts them. */
  moves?: { into: Record<FlowSide, number>; out: Record<FlowSide, number> };
}

/** The token a family states its flows in, where it is not USD: every
 *  figure is the token in units of 10^-scale (rails-ops
 *  reference/lifetime-flows-scrubber.md, "Morpho"). */
export interface FlowUnit {
  symbol: string;
  scale: number;
  /** The side holds and moves this token alone, one for one: its receipts
   *  name no price (`FlowModel.alone`). */
  alone?: true;
}

/** A unit whose side holds and moves no other token, each worth one of it. */
function aloneUnit(
  unit: FlowUnit | undefined,
  held: readonly FlowAssetHeld[],
  moved: readonly (string | null | undefined)[],
): FlowUnit | null {
  if (!unit) return null;
  const rows = held.filter((h) => (h.amount ?? 0) > 0);
  const one = 10 ** unit.scale;
  return rows.length + moved.length > 0 &&
    moved.every((x) => x === unit.symbol) &&
    rows.every((h) => h.symbol === unit.symbol && Math.abs(h.usd / one / h.amount! - 1) < 1e-6)
    ? { ...unit, alone: true }
    : null;
}

type LastFrom = "event" | "estimated";

/** `FlowTimeline.lastFrom` where an open position's balances of today are
 *  worked out from its last event: each side is what the last event
 *  left on it, and what the live read states. */
export const estimatedNow = (
  open: boolean,
  ...sides: [held: number, read: number | null | undefined][]
): { lastFrom?: LastFrom } =>
  open && sides.some(([held, read]) => held > 0 && read == null) ? { lastFrom: "estimated" } : {};

/** A reason as a sentence. */
export const whySentence = (why: string): string => `${why[0].toUpperCase()}${why.slice(1)}.`;

/** What moved after the last event the page holds was not read, so each line of
 *  `keys` is the least it can be today. */
export interface SinceUnread {
  /** Why, as a clause: "the liquidations since the last event were not read". */
  why: string;
  /** The buckets it can have moved. */
  keys: readonly string[];
}

export interface FlowTimeline {
  /** Set where the days carry their marks and counts and no amount: the page
   *  draws the scrubber from them while it reads the rest. `open`: something
   *  is still held. */
  daysOnly?: { open: boolean };
  /** The figures follow the api's 7-day rule (`near=1`). */
  near?: true;
  /** Set where the figures are a token's (Morpho's loan token); absent, USD. */
  unit?: FlowUnit;
  /** Set where each side is in its own token and nothing prices one in the
   *  other (Frankencoin: the collateral token and ZCHF). Each side's figures
   *  are its token in grains, and each bar and each side of the line is drawn
   *  on its own axis (`sideAxis`). `unit` names the figures a view cannot
   *  place on a side. */
  sideUnits?: Record<FlowSide, FlowUnit>;
  /** Set where the second side is held too: what a pool deposit or a stake is
   *  paid and has not claimed. The day's bars then draw it as the first side,
   *  paid in above the line and claimed below it. */
  secondHeld?: true;
  sinceUnread?: SinceUnread;
  buckets: FlowBucket[];
  /** Ascending by day. */
  days: FlowDayRow[];
  live: FlowLive;
  /** Today's price per asset, for an asset held while no event has priced it. */
  todayPrices?: Record<string, number>;
  /** The block today's prices were read at, where the read names one. */
  todayBlock?: number | null;
  /** Per asset, the days a new daily price was recorded: [day, usd, block?]. The last
   *  oracle price recorded on or before each day's end, across every wallet.
   *  A day whose price is not a number has none, and the day before's does
   *  not carry onto it. */
  dailyPrices?: Record<string, DayObs[]>;
  /** Per asset, the days of `dailyPrices` with no price recorded, and the day
   *  whose price each takes: the entry there is that day's price, or not a
   *  number where the day has none (null). */
  priceStands?: Record<string, PriceStands>;
  /** A $1-face side's interest factor (Maker's debt), per asset and day: the
   *  family's words for where its rate comes from, on the factor's row. */
  factorNotes?: Record<string, Record<number, string>>;
  /** The price view's caption for `dailyPrices`: the oracle or store and how
   *  a day's price is chosen ("AaveOracle, the last price recorded each day").
   *  Unset, an asset with `carriedWhy` reads as priced by its events and any
   *  other as the daily price store's. */
  priceSource?: string;
  /** Per asset, what the price view draws beside `dailyPrices`: the rows'
   *  prices as marks and the liquidation level (Liquity V2). */
  priceMarks?: Record<string, PriceMarks>;
  /** The liquidation prices were read and none could be worked out. */
  noLevels?: true;
  /** How far the liquidation prices' reads are, where they are asked in groups. */
  levelReads?: LevelReads;
  /** The position's health factor per day against its line at 1, the price
   *  view's default where the family has it (ruling 7; Aave V3 Ethereum). */
  health?: PriceSeries;
  /** A share price the price view draws in place of the held asset's price
   *  (ruling 8; Sky's chi, a vault's convertToAssets, Maple's pool rate):
   *  `series` in the vault asset, `unitLabel` its symbol, printed to `digits`
   *  places, standing for the asset keyed `asset`. On a timeline with
   *  `sideUnits` it is the price view's one line (Frankencoin's declared
   *  liquidation price). */
  shareLine?: { asset: string; series: PriceSeries; unitLabel: string; name: string; digits?: number };
  /** Today's UTC day number. With it the slider runs to today while anything
   *  is still held after the last event; without it, one stop past that event. */
  today?: number;
  /** What stands for a balance of today that was not read
   *  (lib/shared/flows-last-point.ts): "event", the last event's balances at
   *  that day's prices, on that day; "estimated", today's date, worked out from
   *  the last event (`estimatedNow`). Absent where today's were read. */
  lastFrom?: LastFrom;
  /** Events in the history (the last day row's count when absent). */
  totalEvents?: number;
  /** Transactions in the history, where the day rows count them. */
  totalTxs?: number;
  /** The headline words, the position card's: "Collateral" and "Debt" by default. */
  labels?: { collateral: string; debt: string };
  /** A family's own words for the one-sided bar; each unset one keeps the default. */
  words?: FlowWords;
  /** Token addresses by symbol: the address every flows and timeline icon
   *  resolves through (lib/shared/asset-mark.ts), so the headline, the
   *  panels and the event cards draw the card's mark for an asset whose
   *  symbol has none of its own (a Pendle PT, a long-tail cToken underlying). */
  addresses?: Record<string, string>;
  /** The daily series holds prices only on the days a price was recorded (a
   *  family with no daily price lane builds it from its events): a day or a
   *  line's bin between keeps the last one, and a price older than
   *  NEAR_DAYS is stated as such. */
  seriesCarry?: boolean;
  /** The reserves' indexes at each held day's close: a balance between events
   *  is grown by interest from the event that recorded it. */
  indexes?: FlowIndexes;
  /** Per asset whose daily prices come from its events alone (no daily price
   *  store answers for it): why a day valued at a price recorded on an
   *  earlier day has none for that day. Such a day's figure is drawn dotted. */
  carriedWhy?: Record<string, string>;
  /** The protocol's changes for every position, from the series the page
   *  reads (lib/shared/flows-changes.ts); the events row marks those inside
   *  the life. */
  changes?: FlowChange[];
  /** The family's change log could not be read: the events row says its
   *  markers are unavailable. An empty list is not this. */
  changesUnavailable?: true;
  /** A protocol-wide daily total drawn as its own chart under the events, on
   *  the chart's time axis (lib/shared/flows-pace.ts; Liquity V2's branch
   *  redemptions). */
  activity?: ProtocolActivity;
  /** The panel draws the price chart with its events row and its tie to the
   *  timeline, and no bars, value line or totals: the page holds no position
   *  (a Liquity V2 redeemer). The one-day rule still applies. */
  chartAlone?: true;
  /** The page's Explanation states what went in and out, token by token, so
   *  the panel adds no Totals (a Pendle position). */
  totalsSaid?: true;
}

/** Per-timeline words for the scrubber. Every field is optional and defaults
 *  to the words every lending family reads. */
export interface FlowWords {
  /** What the receipts' sentences call the position and its sides. */
  nouns?: Partial<FlowNouns>;
  /** The solid segment of the supplied side ("Still supplied"). */
  held?: string;
  /** The date label at the last stop ("At the latest block's price"). */
  live?: string;
  /** The last stop of a closed life, where "Close" would not name it (a
   *  redeemer's "Last redemption"). */
  close?: string;
  /** The supplied side's balancing item, for a bar whose dollar axis is a
   *  fixed rate, where everything past what came in is interest. Unset, each
   *  side's balancing item reads "Market move and interest" at every stop:
   *  interest and price change are told apart only at the live stop, so no
   *  stop splits them (rails-ops reference/lifetime-flows-scrubber.md). */
  rest?: string;
  /** Each side's balancing item by name, where a family can say what it
   *  holds (Liquity: "Market move" on the collateral, "Interest since the
   *  last event" on the debt). Signed, the remainder of the printed lines. */
  restBySide?: Partial<Record<FlowSide, string>>;
  /** What each side's balancing item holds, the clause the segment panel
   *  and the receipt close its basis line with. */
  restNote?: Partial<Record<FlowSide, string>>;
  /** Sides whose balancing item is tokens that moved, with no event of the
   *  position's that says so: its receipt names no price. */
  restMoves?: Partial<Record<FlowSide, true>>;
  /** The panel's basis line for a side, where it is not "Each flow is
   *  valued at the price on its own day." */
  basis?: Partial<Record<FlowSide, string>>;
  /** How a side's held or owed figure is valued between events, for its
   *  receipt ("each Trove's …"). */
  heldBasis?: Partial<Record<FlowSide, string>>;
  /** What a side's figure of today counts that the days before it do not. */
  today?: Partial<Record<FlowSide, string>>;
  /** A served series' line receipts: the day rows are summed by the server
   *  and name no legs (`FlowModel.hasLegs` false). */
  served?: string;
  /** The basis a side's held figure is priced on, where the family has two
   *  (f(x)'s anchor leg): a leg on another basis leaves Market move with no
   *  figure (`FlowLeg.basis`). */
  priceBasis?: Partial<Record<FlowSide, string>>;
  /** The Explanation's clause on the prices the line is drawn at, where it is
   *  not the index's daily prices. */
  linePrices?: string;
  /** How the Totals' Deposited and Borrowed price each flow, where it is not
   *  "each at the oracle price at its block". */
  throughput?: string;
  /** The Totals receipt's formula, where it is not "Σ amount × price at block". */
  throughputFormula?: string;
  /** The timeline's card for a moment between events (lib/shared/flow-moment.ts). */
  moment?: FlowMomentWords;
  /** Why the dot after an event can sit off the line beside more having
   *  happened that day, where it is not the day's price against the event's. */
  dotOffLine?: string;
  /** What the value line draws, for the how-to-read, where the position has
   *  no collateral and debt ("the claim's value in GHO"). */
  valueLine?: string;
  /** The Explanation's words for a mark under the line, where a family's
   *  event of that kind has a name of the family's (Frankencoin's sales, PWN's default
   *  claim under the red triangle). */
  marks?: Partial<Record<FlowTick, string>>;
}

/** A family's words for the card that states the position at a moment
 *  between its events. */
export interface FlowMomentWords {
  /** Sides counted at a $1 face, whose daily price in the model is the
   *  interest built on the recorded balance since the last event: their
   *  token figure is their USD figure (a Liquity Trove's debt). */
  face?: FlowSide[];
  /** Sides stated in their token alone, with no price beside it (a side
   *  whose figures are its own token, `FlowTimeline.sideUnits`). */
  tokensOnly?: FlowSide[];
  /** Why a side states no USD where no price was recorded that day. */
  noPrice?: Partial<Record<FlowSide, string>>;
  /** Lines under the figures, on what the moment leaves out. */
  notes?: string[];
  /** A face side whose interest is a contract's sum by the whole minute from
   *  `start`, stopped at `deadline` (PWN v1.2/v1.3: principal × APR × whole
   *  minutes ÷ 5,256,000,000, `apr` in the terms' hundredths of a percent).
   *  The card states that sum where it would state the rate's straight line. */
  minuteSum?: { start: number; deadline: number | null; principal: number; apr: number };
  /** The year, in seconds, a face side's rate builds over (365.25 days where
   *  unset; Liquity V2 and its forks: 365 days). */
  yearSeconds?: number;
  /** The rate compounds each second (Maker's stability fee, through Jug's
   *  rpow): the rate is continuous and the factor e^(rate × time); else
   *  simple, 1 + rate × time. */
  compound?: true;
}

/** A held asset whose price, at some date, is older than the gap allowed. */
export interface StalePrice {
  symbol: string;
  side: FlowSide;
  /** Unix seconds of the price used. */
  pricedAt: number;
  usd: number;
}

/** A day that repriced a held asset after a stale stretch. */
export interface Repricing {
  /** Slider stop (day index). */
  day: number;
  symbol: string;
  /** Unix seconds of the previous price. */
  from: number;
}

interface FlowRow {
  /** Slider stop of the active day. */
  day: number;
  events: number;
  /** Transactions through the day, where the day rows count them. */
  txs: number | null;
  cum: Record<string, number>;
  /** The running USD per `${bucket}|${symbol}` the day moved. */
  cells: { bucket: string; symbol: string; usd: number }[];
  /** The day's legs that carry their parts (`FlowDayRow.legs`). */
  legs: FlowLeg[];
  plain?: FlowDayRow["plain"];
  /** Through this row: the lines with legs, and each line's unpriced assets. */
  withLegs: string[];
  unpriced: Record<string, string[]>;
  /** The lines with a leg left out of their dollars. */
  left?: string[];
  /** The day's events a served row leaves out, and through this row by line. */
  leftOut?: FlowDayRow["leftOut"];
  leftBy?: Record<string, LeftOut>;
  /** The assets behind a day with no high (`FlowDayRow.noHigh`). */
  noHigh?: string[];
}

export interface FlowModel {
  daysOnly?: FlowTimeline["daysOnly"];
  near?: true;
  /** The timeline's token axis, where it has one; absent, USD. */
  unit?: FlowUnit;
  /** Each side's token, where the sides have no common unit
   *  (`FlowTimeline.sideUnits`), and each bar's axis. */
  sideUnits?: Record<FlowSide, FlowUnit>;
  sideAxes?: Record<FlowSide, { max: number; ticks: number[] }>;
  /** The unit of each side that holds and moves that token alone. */
  alone?: Partial<Record<FlowSide, FlowUnit>>;
  secondHeld?: true;
  sinceUnread?: SinceUnread;
  buckets: FlowBucket[];
  /** One per active day, ascending. */
  rows: FlowRow[];
  /** UTC midnight of the first event's day, ms. */
  start: number;
  /** Every row states its legs (`daysFromEvents`): the lines' receipts can
   *  list them. A served series does not. */
  hasLegs: boolean;
  /** Day index of the last event's day. */
  lastDay: number;
  /** The final stop: today, at live prices. */
  liveStop: number;
  /** What the final stop's balances rest on while anything is held
   *  (lib/shared/flows-last-point.ts). */
  lastRests: "read" | "estimated" | "event";
  /** Day indexes that carry at least one event, ascending, unique. */
  eventDays: number[];
  /** The tick strip: one entry per active day, with the timeline's names
   *  for the events that moved a bucket that day. */
  ticks: {
    day: number;
    tick: FlowEvent["tick"];
    kinds: string[];
    /** The sides that moved into the position (a supply, a repay) and out to
     *  the wallet (a withdrawal, a borrow) that day; the events row draws a
     *  bar above the line for the first and below it for the second. */
    flow: { into: FlowSide[]; out: FlowSide[] };
    /** The day's movement was another account's act (`FlowDayRow.byOther`). */
    byOther?: true;
    /** What the day's mark stands for (`flow-marks.ts`). */
    marks?: MarkKind[];
  }[];
  repricings: Repricing[];
  /** The timeline's protocol changes (`FlowTimeline.changes`), by UTC day
   *  number. */
  changes: FlowChange[];
  /** The timeline's change log could not be read (`FlowTimeline.changesUnavailable`). */
  changesUnavailable: boolean;
  /** The timeline's protocol activity (`FlowTimeline.activity`), or null. */
  activity: ProtocolActivity | null;
  /** The timeline's `chartAlone`: no position, so no state between events. */
  chartAlone?: true;
  live: FlowLive;
  /** The live read finds debts the events do not show: what is owed on a past
   *  day has no figure, nor today's where `live` leaves one out. `why`, a sentence. */
  unseenDebt?: UnseenDebtDays;
  /** Held and owed, valued, at the end of each stop before the live one. */
  valued: { collateral: number; debt: number }[];
  /** The most the collateral was worth during each stop before the live one:
   *  the day row's `collateralHigh`, else the day's collateral inflow over its
   *  events, and never under the stop's close; 0 on a day with none
   *  (`FlowDayRow.noHigh`). The busy rule's peak
   *  (`lib/shared/flows-busy.ts`). */
  collateralHigh: number[];
  /** Held assets on an old price, per stop (only stops that have any). */
  stale: Map<number, StalePrice[]>;
  /** Per stop, the held and owed figures that rest on a price or a read the
   *  page does not have, and why (only stops that have any). */
  unsure: Map<number, FlowReason[]>;
  /** The flows that rest on one: each reason's first stop. */
  unsureFlows: { stop: number; side: FlowSide; why: string; symbol?: string }[];
  /** The live figures that rest on a read naming no block (ui-jobs 743). */
  liveUnsure: FlowReason[];
  /** The sides whose live figure is its rows' shown products (ui-jobs 743). */
  liveStated: FlowSide[];
  /** Whether held assets are valued at a daily price series. */
  daily: boolean;
  /** Days a price may age before the asset is on an old price. */
  gapDays: number;
  totalEvents: number;
  /** Transactions in the history, where the day rows count them. */
  totalTxs: number | null;
  /** The headline words. */
  labels: { collateral: string; debt: string };
  words: FlowWords;
  /** Token addresses by symbol, for icons (`FlowTimeline.addresses`). */
  addresses?: Record<string, string>;
  /** Each asset held and owed at the end of each stop before the live one,
   *  and at the live stop. */
  heldAt: FlowAssetHeld[][];
  /** Per stop, each side's held assets with no price that day: the side's
   *  figure there has none (ui-jobs 743). */
  heldUnpriced: Map<number, Record<FlowSide, string[]>>;
  liveHeld: FlowAssetHeld[];
  /** Per stop, and at the live one, the collateral the figure stands without
   *  (`smallWithout`, near-price.ts): not in `heldAt` or `liveHeld`, whose rows
   *  are summed; `assetsAt` lists it. */
  heldWithout: Map<number, SmallHeld[]>;
  liveWithout: SmallHeld[];
  /** The shared x-axis, fixed for the position so bars never rescale. */
  axis: { max: number; ticks: number[] };
  /** Each bar's length at the live stop, for the "today" outline. */
  today: { collateral: number; debt: number };
  /** A model cut to a window (`windowModel`): what was held and owed when
   *  the window opens, at the close of the day before, with the counts
   *  through that day. The bars' sources start with it. */
  opening?: {
    /** Unix seconds of the window's first day. */
    ts: number;
    collateral: number;
    debt: number;
    held: FlowAssetHeld[];
    /** The assets held then with no price: their side states no figure. */
    unpriced?: Record<FlowSide, string[]>;
    without?: SmallHeld[];
    events: number;
    txs: number | null;
  };
}

/** What a line adds to its events' sum today, in the line's figure: the amount
 *  (`priced`: worked out at a price) and where it comes from, or why the page did
 *  not read it. */
export type SinceEvents =
  | { usd: number | null; priced: boolean; from?: FlowTimeline["live"]["pendingFrom"] }
  | { why: string };

export interface FlowSegment {
  key: string;
  label: string;
  /** "held" solid and "out" hatched on the bar; "in" an exact source and
   *  "estimate" the balancing item on the line under it. */
  fill: "held" | "out" | "in" | "estimate";
  tone?: FlowTone;
  hatch?: FlowHatch;
  link?: string;
  /** Drawn width in USD (clamped so the strip never overruns its bar). */
  width: number;
  /** The figure the line under the bar states (signed for a balancing item). */
  value: number;
  /** A balancing item that can go either way: its figure carries a sign. */
  signed?: boolean;
  /** A balancing item: what it holds, for the basis line and its receipt. */
  note?: string;
  /** A balancing item of tokens that moved (`FlowWords.restMoves`). */
  moves?: true;
  /** The basis line's opening sentence for the side, and (on the held
   *  segment) how the held figure is valued between events. */
  basis?: string;
  /** A line of legs that carry their parts: every leg to the stop, for the
   *  receipt; and the assets of any unpriced leg, where the line draws no
   *  figure. */
  legs?: FlowLeg[];
  unpriced?: string[];
  /** The line's dollars leave out events with no price. */
  leftOut?: true;
  /** The least the line can be today, and why (`FlowTimeline.sinceUnread`). */
  atLeast?: string;
  /** Which, on a served series' line, which has no legs to say it. */
  leftOutBy?: LeftOut;
  /** On the live held segment in a token's units: `unpriced` are the assets
   *  whose current price was not read. */
  notRead?: true;
  /** On the held segment, those of `unpriced` whose balance today was not read. */
  unread?: string[];
  /** On what is owed, then or at the opening, why it has no figure: a debt the
   *  events do not show, which `unpriced` names (`FlowModel.unseenDebt`). */
  unseen?: string;
  /** On the held and opening collateral, what the figure stands without. */
  without?: SmallHeld[];
  /** On the held segment, a part of the side the page has no amount for. */
  leaves?: FlowLeaves;
  /** On today's held segment, what it counts that the days before do not. */
  today?: string;
  /** On a line whose legs carry no parts: how many events it adds, and the
   *  first and last of them (not enumerable). */
  adds?: (symbol?: string) => LineSpan;
  /** On today's line that adds what came after the last event, or could not
   *  read it: that part, for the receipt (not enumerable). */
  since?: (symbol?: string) => SinceEvents | undefined;
  /** On the held segment of a side in a token's units: its assets, each at its
   *  value in the unit (not enumerable). */
  unitRows?: FlowAssetHeld[];
  /** On the balancing item: the bar's length, and the sources beside it. */
  of?: { whole: number; beside: number };
  /** A line of a served series: the sentence its receipt states in place
   *  of the legs (`FlowWords.served`). */
  served?: string;
  /** On the held segment at a past stop: each held asset with its price,
   *  day and block, for the receipt (not enumerable). */
  heldRows?: FlowAssetHeld[];
  /** On the held segment: the basis its price stands on, where the family
   *  has two (`FlowWords.priceBasis`). */
  priceBasis?: string;
  /** The balancing item worked out in cents (`sideSumRows`): what is held or
   *  owed less the lines above it, or why it has no figure. */
  market?: MarketMove;
}

/** Market move in cents: the held figure less the lines, each a sum of shown
 *  products; no figure where a line is unpriced or the two values stand on
 *  different bases, and the line that says which. */
export type MarketMove = { cents: number; held: number; lines: number } | { none: string };

/** The line under a ledger whose two values stand on different bases. */
export const differentBases = (then: string, now: string): string =>
  `The two values stand on different bases (${then} then, ${now} now).`;

export interface FlowSideState {
  /** What is still there: the solid segment. */
  now: number;
  /** Everything that came in: the bar's whole length. */
  total: number;
  /** Everything that left. */
  out: number;
  /** The bar: held first, then each outflow. */
  bar: FlowSegment[];
  /** The line under the bar: exact inflows, then the balancing item. They
   *  add up to the bar's length. */
  sources: FlowSegment[];
  /** The model's `near`. */
  near?: true;
}

export interface FlowState {
  stop: number;
  isLive: boolean;
  /** Events on or before the stop. */
  count: number;
  /** Transactions on or before the stop, where the day rows count them. */
  txs: number | null;
  collateral: FlowSideState;
  debt: FlowSideState;
  /** Held assets valued at an old price at this stop. */
  stale: StalePrice[];
}

export const DAY_MS = 86_400_000;
const DAY_S = 86_400;
/** A held position below this many dollars is not named as stale. */
export const STALE_FLOOR_USD = 1;
/** A repricing is marked when it moves its side's value by this share. */
const REPRICE_SHARE = 0.01;

const utcDay = (tsSec: number): number => Math.floor(tsSec / DAY_S);

/** The largest of 1, 2, 2.5 or 5 × 10^k not above `x`. */
function niceStepBelow(x: number): number {
  if (!(x > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(x));
  const m = x / p;
  const f = m >= 5 ? 5 : m >= 2.5 ? 2.5 : m >= 2 ? 2 : 1;
  return f * p;
}

/** What each side's bar draws as held at the close of a day: nothing where an
 *  asset held has no price. The bars' scale is the most they draw, so a day
 *  with no figure does not set it. */
export function drawnHeld(m: Pick<FlowModel, "valued" | "heldUnpriced">, stop: number): Record<FlowSide, number> {
  const gap = m.heldUnpriced.get(stop);
  const v = m.valued[stop];
  return {
    collateral: gap?.collateral.length ? 0 : (v?.collateral ?? 0),
    debt: gap?.debt.length ? 0 : (v?.debt ?? 0),
  };
}

/** Whether an asset held or owed on a side today has no price. */
export const liveGap = (m: Pick<FlowModel, "liveHeld">, side: FlowSide): boolean =>
  m.liveHeld.some((h) => h.side === side && h.unpriced);

/** `drawnHeld` today. */
export const drawnLive = (m: Pick<FlowModel, "live" | "liveHeld">): Record<FlowSide, number> => ({
  collateral: liveGap(m, "collateral") ? 0 : m.live.collateralUsd,
  debt: liveGap(m, "debt") ? 0 : m.live.debtUsd,
});

/** The axis for a peak bar length: gridlines at a round step, the end a
 *  little past the peak (on a fifth of that step) so the longest bar never
 *  touches the edge. */
export function axisFor(peak: number): { max: number; ticks: number[] } {
  if (!(peak > 0)) return { max: 1, ticks: [0] };
  const step = niceStepBelow(peak / 3);
  const grain = step / 5;
  const max = Math.ceil((peak * 1.02) / grain) * grain;
  // The margin and the rounding are a millionth of the step, so a peak of any
  // size gives distinct ticks and a bounded loop (a vault holder's 1 wei of
  // shares, ui-jobs 379).
  const decimals = Math.min(100, Math.max(0, Math.ceil(-Math.log10(step)) + 6));
  const ticks: number[] = [];
  for (let i = 0; i * step <= max + step * 1e-6; i++) ticks.push(Number((i * step).toFixed(decimals)));
  return { max, ticks };
}

/** Whether the axis label at `i` of `count` is drawn below the sm breakpoint.
 *  An axis of more than five labels keeps the first, the last and every other
 *  one between that sits two steps clear of the last ("$12.5M$15.0M" ran
 *  together at 390px). */
export function axisLabelOnPhone(i: number, count: number): boolean {
  const last = count - 1;
  return !(last > 4 && i !== 0 && i !== last && (i % 2 === 1 || last - i < 2));
}

/** A page's events as day rows: each day's running totals, the balances its
 *  events stated, and the prices they carried, as the day's last event left
 *  them. `before`: the rows of the days the events follow. */
export function daysFromEvents(
  bucketKeys: string[],
  events: FlowEvent[],
  before: readonly FlowDayRow[] = [],
): FlowDayRow[] {
  const ordered = [...events].sort((a, b) => a.ts - b.ts || a.block - b.block);
  const cum: Record<string, number> = Object.fromEntries(bucketKeys.map((k) => [k, 0]));
  const cumAsset: Record<string, number> = {};
  const days: FlowDayRow[] = [];
  let cur: {
    day: number;
    sides: Set<"collateral" | "debt">;
    /** The day's strongest event that is not a movement. */
    mark: FlowTick | null;
    rates: Set<"rate-delegate" | "rate-owner">;
    byOther: boolean;
    balances: Map<string, FlowEvent["balances"][number]>;
    prices: Map<string, { usd: number; ts: number; block: number }>;
    cells: Set<string>;
    unsure: Map<string, FlowUnsure>;
    legs: FlowLeg[];
    plain: NonNullable<FlowDayRow["plain"]>;
    /** The most the collateral was worth after one of the day's events; null
     *  once an event leaves a held collateral asset without a price. */
    high: number | null;
    acts: FlowEvent[];
  } | null = null;
  // Every balance and price the events have stated so far, for the value of
  // the collateral after each event.
  const runBal = new Map<string, FlowEvent["balances"][number]>();
  const runPrice = new Map<string, number>();
  let n = 0;
  let txs = 0;
  let lastTx: string | null = null;
  for (const d of before) {
    Object.assign(cum, d.cum);
    for (const c of d.cumAsset ?? []) cumAsset[`${c.bucket}|${c.symbol}`] = c.usd;
    for (const b of d.balances) runBal.set(`${b.side}:${b.asset}`, b);
    for (const p of d.prices) runPrice.set(p.asset, p.usd);
    for (const e of d.acts ?? []) if (e.countsTx !== false) lastTx = e.tx?.toLowerCase() ?? null;
    n = d.events;
    txs = d.txs ?? 0;
  }
  const close = () => {
    if (!cur) return;
    days.push({
      day: cur.day,
      events: n,
      tick: cur.mark ?? (cur.sides.size === 2 ? "both" : cur.sides.has("debt") ? "debt" : "collateral"),
      ...(cur.rates.size ? { rates: [...cur.rates] } : {}),
      ...(cur.byOther ? { byOther: true as const } : {}),
      cum: { ...cum },
      balances: [...cur.balances.values()],
      prices: [...cur.prices].map(([asset, p]) => ({ asset, usd: p.usd, ts: p.ts, block: p.block })),
      txs,
      cumAsset: [...cur.cells].map((c) => ({
        bucket: c.slice(0, c.indexOf("|")),
        symbol: c.slice(c.indexOf("|") + 1),
        usd: cumAsset[c],
      })),
      ...(cur.unsure.size ? { unsure: [...cur.unsure.values()] } : {}),
      legs: cur.legs,
      ...(Object.keys(cur.plain).length ? { plain: cur.plain } : {}),
      ...(cur.high != null ? { collateralHigh: cur.high } : {}),
      acts: cur.acts,
    });
    cur = null;
  };
  for (const ev of ordered) {
    const day = utcDay(ev.ts);
    if (cur && cur.day !== day) close();
    cur ??= {
      day,
      sides: new Set(),
      mark: null,
      rates: new Set(),
      byOther: false,
      balances: new Map(),
      prices: new Map(),
      cells: new Set(),
      unsure: new Map(),
      legs: [],
      plain: {},
      high: 0,
      acts: [],
    };
    cur.acts.push(ev);
    n += 1;
    // A transaction's events are consecutive; the card leaves some out.
    if (ev.countsTx !== false) {
      const tx = ev.tx ? ev.tx.toLowerCase() : null;
      if (tx == null || tx !== lastTx) {
        txs += 1;
        lastTx = tx;
      }
    }
    for (const p of ev.prices) if (p.usd > 0) cur.prices.set(p.asset, { usd: p.usd, ts: ev.ts, block: ev.block });
    // The lines the event moves with a leg that carries no parts, its legs that do apart.
    const plain = new Map<string, number>();
    for (const leg of ev.legs) {
      if (!(leg.bucket in cum)) continue;
      const parts = hasParts(leg);
      if (parts) {
        cur.legs.push({ ...leg, ts: ev.ts, event: ev.id });
        // An unpriced leg adds nothing: its line draws no figure (`bucketLegs`).
        if (leg.usd == null) continue;
      }
      const usd = leg.usd;
      if (usd == null || !Number.isFinite(usd)) continue;
      if (!parts)
        for (const k of [leg.bucket, `${leg.bucket}|${leg.symbol ?? ""}`])
          plain.set(k, Math.max(plain.get(k) ?? 1, leg.sumOf?.events ?? 1));
      cum[leg.bucket] = addLeg(cum[leg.bucket], leg);
      if (leg.symbol) {
        const cell = `${leg.bucket}|${leg.symbol}`;
        cumAsset[cell] = addLeg(cumAsset[cell] ?? 0, leg);
        cur.cells.add(cell);
      }
    }
    for (const [k, events] of plain) {
      const had = cur.plain[k];
      cur.plain[k] = { events: (had?.events ?? 0) + events, first: had?.first ?? ev.ts, last: ev.ts };
    }
    for (const b of ev.balances) cur.balances.set(`${b.side}:${b.asset}`, b);
    for (const p of ev.prices) if (p.usd > 0) runPrice.set(p.asset, p.usd);
    for (const b of ev.balances) runBal.set(`${b.side}:${b.asset}`, b);
    if (cur.high != null) {
      let coll: number | null = 0;
      for (const b of runBal.values()) {
        if (b.side !== "collateral" || !(b.amount > 0)) continue;
        const usd = runPrice.get(b.asset);
        if (usd == null) {
          coll = null;
          break;
        }
        coll += b.amount * usd;
      }
      cur.high = coll == null ? null : Math.max(cur.high, coll);
    }
    for (const u of ev.unsure ?? []) {
      const k = `${u.side}|${u.symbol ?? ""}|${u.why}`;
      const had = cur.unsure.get(k);
      cur.unsure.set(k, had ? { ...had, held: had.held || u.held, untilNext: had.untilNext || u.untilNext } : u);
    }
    if (ev.byOther && (ev.tick === "both" || ev.tick === "collateral" || ev.tick === "debt")) cur.byOther = true;
    if (ev.tick === "both") {
      cur.sides.add("collateral");
      cur.sides.add("debt");
    } else if (ev.tick === "collateral" || ev.tick === "debt") cur.sides.add(ev.tick);
    else {
      if (ev.tick === "rate-delegate" || ev.tick === "rate-owner") cur.rates.add(ev.tick);
      if (cur.mark == null || tickRank(ev.tick) > tickRank(cur.mark)) cur.mark = ev.tick;
    }
  }
  close();
  return days;
}

/** One asset's price at a stop: the newer of its daily series and its events'. */
interface PriceAt {
  usd: number;
  /** Unix seconds the price was recorded (a series price: its day's start). */
  ts: number;
  /** Stop of the day it was recorded. */
  day: number;
  series: boolean;
  /** The block it was read at, where the source names one. */
  block?: number | null;
  /** A face side's factor: where its rate comes from, in the family's words. */
  factorNote?: string;
}

/** Through each row, the lines with legs and their unpriced assets: small,
 *  so a stop decides its gaps without walking the legs. */
function markLegs(rows: FlowRow[]): void {
  const seen = new Set<string>();
  const gaps: Record<string, string[]> = {};
  // The lines with a leg left out, and those with dollars.
  const left = new Map<string, Set<string>>();
  const counted = new Set<string>();
  const by: Record<string, LeftOut> = {};
  for (const r of rows) {
    for (const l of r.legs) {
      if (!hasParts(l)) continue;
      seen.add(l.bucket);
      if (l.usd != null) counted.add(l.bucket);
      if (l.leftOut) left.set(l.bucket, (left.get(l.bucket) ?? new Set()).add(l.symbol ?? ""));
      if (isGap(l) && l.symbol && !(gaps[l.bucket] ??= []).includes(l.symbol)) gaps[l.bucket].push(l.symbol);
    }
    r.withLegs = [...seen];
    r.unpriced = Object.fromEntries(Object.entries(gaps).map(([k, v]) => [k, [...v]]));
    for (const { bucket, ...of } of r.leftOut ?? []) {
      by[bucket] = [...(by[bucket] ?? []), of];
      left.set(bucket, (left.get(bucket) ?? new Set()).add(of.symbol));
    }
    // A served line has dollars once its total does.
    for (const k of Object.keys(by)) if (Math.abs(r.cum[k] ?? 0) >= 0.005) counted.add(k);
    r.leftBy = Object.keys(by).length > 0 ? { ...by } : undefined;
    if (left.size === 0) continue;
    r.left = [...left.keys()];
    for (const [k, symbols] of left)
      if (!counted.has(k)) r.unpriced[k] = [...new Set([...(r.unpriced[k] ?? []), ...symbols])];
  }
}

const models = new WeakMap<FlowTimeline, FlowModel | null>();

/** `buildFlowModel`, once per timeline: the page's cards, its panel and a
 *  closed card's peaks read the same one. */
export function flowModelOf(t: FlowTimeline): FlowModel | null {
  let m = models.get(t);
  if (m === undefined) models.set(t, (m = buildFlowModel(t)));
  return m;
}

/** Replay the day rows into the model the scrubber reads. */
export function buildFlowModel(t: FlowTimeline): FlowModel | null {
  const days = [...t.days].sort((a, b) => a.day - b.day);
  if (days.length === 0) return null;
  const startDay = days[0].day;
  const start = startDay * DAY_MS;
  const daily = !!t.dailyPrices && Object.keys(t.dailyPrices).length > 0;
  const outOf = (side: FlowSide, c: Record<string, number>) =>
    t.buckets.filter((b) => b.side === side && b.dir === "out").reduce((s, b) => s + (c[b.key] ?? 0), 0);

  const rows: FlowRow[] = days.map((d) => ({
    day: d.day - startDay,
    events: d.events,
    txs: d.txs ?? null,
    cum: { ...d.cum },
    cells: d.cumAsset ?? [],
    legs: d.legs ?? [],
    ...(d.plain ? { plain: d.plain } : {}),
    withLegs: [],
    unpriced: {},
    ...(d.leftOut ? { leftOut: d.leftOut } : {}),
    ...(d.noHigh ? { noHigh: d.noHigh } : {}),
  }));
  markLegs(rows);
  const lastDay = rows[rows.length - 1].day;
  // A row whose events equal the row before's holds a balance the protocol set
  // with no event (Aave V3 Core's GHO discount settlement, 3 Jul 2025): the
  // balances read it, but it is not an event day and draws no tick.
  const stepOnly = (i: number) => i > 0 && days[i].events === days[i - 1].events;
  const eventDays = rows.filter((_, i) => !stepOnly(i)).map((r) => r.day);

  // Held balances after the last active day, to see whether the slider runs on.
  const heldEnd = new Map<string, number>();
  for (const d of days) for (const b of d.balances) heldEnd.set(`${b.side}:${b.asset}`, b.unread ? 1 : b.amount);
  const stillHeld = t.daysOnly?.open ?? [...heldEnd.values()].some((v) => v > 0);
  const fromEvent = t.lastFrom === "event" && stillHeld;
  const liveStop = t.today != null && stillHeld && !fromEvent ? Math.max(lastDay + 1, t.today - startDay) : lastDay + 1;

  // Each asset's daily observations as stops, ascending.
  const series = new Map<
    string,
    { day: number; usd: number; block: number | null; from: number; factorNote?: string }[]
  >();
  for (const [asset, obs] of Object.entries(t.dailyPrices ?? {})) {
    const stands = new Map(t.priceStands?.[asset]);
    series.set(
      asset,
      obs
        .map(([d, usd, block]) => {
          const factorNote = t.factorNotes?.[asset]?.[d];
          const from = (stands.get(d) ?? d) - startDay;
          return { day: d - startDay, usd, block: block ?? null, from, ...(factorNote ? { factorNote } : {}) };
        })
        // A day that states no number has no price, and the day before's does
        // not carry onto it (a Maker stretch with no rate).
        .filter((o) => o.usd > 0 || Number.isNaN(o.usd))
        .sort((a, b) => a.day - b.day),
    );
  }
  const seriesAt = (asset: string, stop: number, from: { i: number }): PriceAt | null => {
    const obs = series.get(asset);
    if (!obs) return null;
    while (from.i + 1 < obs.length && obs[from.i + 1].day <= stop) from.i++;
    const o = obs[from.i];
    return o && o.day <= stop
      ? {
          usd: o.usd,
          ts: (startDay + o.from) * DAY_S,
          day: o.from,
          series: true,
          block: o.block,
          ...(o.factorNote ? { factorNote: o.factorNote } : {}),
        }
      : null;
  };

  const held = new Map<
    string,
    { symbol: string; side: FlowSide; amount: number; index?: number; unread?: string; day: number }
  >();
  const eventPrice = new Map<string, PriceAt>();
  const seriesCursor = new Map<string, { i: number }>();
  /** The asset's last price recorded by a stop, however old. */
  const lastPrice = (asset: string, stop: number): number | undefined => {
    const s = (series.get(asset) ?? []).findLast((o) => o.day <= stop && o.usd > 0);
    const e = eventPrice.get(asset);
    return s && e ? (e.day > s.day ? e.usd : s.usd) : (s ?? e)?.usd;
  };
  const valued: FlowModel["valued"] = [];
  const heldAt: FlowAssetHeld[][] = [];
  const heldUnpriced: FlowModel["heldUnpriced"] = new Map();
  const heldWithout: FlowModel["heldWithout"] = new Map();
  const inDollars = !t.unit && !t.sideUnits;
  const faceSides = new Set(t.words?.moment?.face ?? []);
  const stale: FlowModel["stale"] = new Map();
  type Reason = FlowReason;
  const reason = (u: Reason): Reason => ({
    side: u.side,
    why: u.why,
    ...(u.symbol ? { symbol: u.symbol } : {}),
    ...(u.leaves ? { leaves: u.leaves } : {}),
  });
  /** Reasons by what they say, in the order first given. */
  const keyOf = (r: Reason) => `${r.side}|${r.symbol ?? ""}|${r.why}`;
  const unsure: FlowModel["unsure"] = new Map();
  const unsureFlows: FlowModel["unsureFlows"] = [];
  const flowsNamed = new Set<string>();
  /** Reasons that stand from an event day until the next one (`untilNext`). */
  let standing = new Map<string, Reason>();
  const repricings: Repricing[] = [];
  let prevPrice = new Map<string, PriceAt>();
  let di = 0;
  // A side with a balance not read today has no figure after its last event.
  const unreadLive = (t.live.assets ?? []).filter((a) => a.unread);
  const lastMove: Partial<Record<FlowSide, number>> = {};
  if (unreadLive.length) {
    const had = new Map<string, number>();
    for (const d of days)
      for (const b of d.balances) {
        const k = `${b.side}:${b.asset}`;
        if (b.amount !== (had.get(k) ?? 0)) lastMove[b.side] = d.day - startDay;
        had.set(k, b.amount);
      }
  }
  /** An event day's prices and balances, and the reasons it leaves standing. */
  const take = (d: FlowDayRow) => {
    standing = new Map();
    for (const u of d.unsure ?? []) if (u.untilNext) standing.set(keyOf(u), reason(u));
    for (const p of d.prices)
      if (p.usd > 0)
        eventPrice.set(p.asset, {
          usd: p.usd,
          ts: p.ts,
          day: utcDay(p.ts) - startDay,
          series: false,
          block: p.block ?? null,
        });
    for (const b of d.balances)
      held.set(`${b.side}:${b.asset}`, {
        symbol: b.symbol,
        side: b.side,
        amount: b.amount,
        ...(b.index != null ? { index: b.index } : {}),
        ...(b.unread ? { unread: b.unread } : {}),
        day: d.day,
      });
  };

  for (let stop = 0; stop < liveStop; stop++) {
    const unsureHere = new Map<string, Reason>();
    const note = (r: Reason) => {
      const k = keyOf(r);
      if (!unsureHere.has(k)) unsureHere.set(k, r);
    };
    if (di < days.length && days[di].day - startDay === stop) {
      const d = days[di++];
      take(d);
      for (const u of d.unsure ?? []) {
        const r = reason(u);
        if (u.held || u.untilNext) note(r);
        const k = keyOf(r);
        if (flowsNamed.has(k)) continue;
        flowsNamed.add(k);
        unsureFlows.push({ stop, ...r });
      }
    } else for (const [k, u] of standing) unsureHere.set(k, u);
    const priceNow = new Map<string, PriceAt>();
    const noPrice = new Set<string>();
    const unpricedHere: Record<FlowSide, string[]> = { collateral: [], debt: [] };
    let coll = 0;
    let debt = 0;
    const staleHere: StalePrice[] = [];
    let lines: {
      asset: string;
      h: { symbol: string; side: FlowSide; amount: number };
      usd: number;
      p: PriceAt | undefined;
      grown?: FlowGrowth;
    }[] = [];
    const unstated: FlowAssetHeld[] = [];
    for (const [key, recorded] of held) {
      if (recorded.unread) {
        unpricedHere[recorded.side].push(recorded.symbol);
        unstated.push({ ...unreadToday(recorded.side, recorded.symbol), unreadWhy: recorded.unread });
        continue;
      }
      if (!(recorded.amount > 0)) continue;
      const asset = key.slice(key.indexOf(":") + 1);
      // Interest since the event that recorded it, where the indexes say.
      const g = grownBalance(
        t.indexes,
        asset,
        recorded.side,
        recorded.amount,
        recorded.day,
        recorded.index,
        startDay + stop,
      );
      const h = { symbol: recorded.symbol, side: recorded.side, amount: g.amount };
      let p = priceNow.get(asset);
      if (!p) {
        const cursor = seriesCursor.get(asset) ?? { i: 0 };
        seriesCursor.set(asset, cursor);
        const s = seriesAt(asset, stop, cursor);
        const e = eventPrice.get(asset);
        // The newer of the two; on one day the series (the day's end) wins.
        const best = s && e ? (e.day > s.day ? e : s) : (s ?? e ?? null);
        // A series day that states no number: no price, and nothing else
        // stands in for it.
        if (best && Number.isNaN(best.usd)) noPrice.add(asset);
        else if (best) {
          p = best;
          priceNow.set(asset, best);
        }
      }
      // The chart and the bars value at the day's price; the held figure's
      // receipt states each asset's shown product at its block, and an asset
      // with no price that day leaves the side with no held figure (ui-jobs
      // 743). A unit model keeps its arithmetic. A priced asset in dollars
      // is its shown product to the cent, so every figure the panel prints
      // from it is its rows' cents.
      const usdPer = p?.usd ?? (noPrice.has(asset) ? 0 : (t.todayPrices?.[asset] ?? 0));
      const cents = inDollars && p != null;
      const usd = cents
        ? faceSides.has(h.side)
          ? shownUsd(faceAmount(h.amount, usdPer), 1)
          : shownUsd(h.amount, usdPer)
        : h.amount * usdPer;
      // (In a token's units only a day that states it has no price is one.)
      const none = !p && (inDollars || noPrice.has(asset));
      if (none) unpricedHere[h.side].push(h.symbol);
      if (h.side === "collateral") coll = cents ? addCents(coll, usd) : coll + usd;
      else debt = cents ? addCents(debt, usd) : debt + usd;
      lines.push({ asset, h, usd, p, ...(g.grown ? { grown: g.grown } : {}) });
      // A price from another day, where only the events record one or the day has none.
      const carried = t.carriedWhy?.[asset];
      if (carried && p && p.day !== stop && usd >= STALE_FLOOR_USD)
        note({ side: h.side, why: `${h.symbol} is valued at its price of ${dayStampOf(p.ts)}: ${carried}` });
      if (p && usd >= STALE_FLOOR_USD) {
        if (stop - p.day > NEAR_DAYS) staleHere.push({ symbol: h.symbol, side: h.side, pricedAt: p.ts, usd });
      }
    }
    // Collateral under a cent with no price: the day's figure stands without it.
    const noFigure = unpricedHere.collateral.length ? lines.filter((l) => !l.p && l.h.side === "collateral") : [];
    if (inDollars && smallWithout(noFigure.map((l) => ({ amount: l.h.amount, last: lastPrice(l.asset, stop) })))) {
      heldWithout.set(
        stop,
        noFigure.map(({ asset, h, grown }) => ({
          side: h.side,
          symbol: h.symbol,
          asset,
          amount: h.amount,
          usd: 0,
          unpriced: true as const,
          without: true as const,
          ...(grown ? { grown } : {}),
        })),
      );
      unpricedHere.collateral = unstated.filter((a) => a.side === "collateral").map((a) => a.symbol);
      lines = lines.filter((l) => !noFigure.includes(l));
      coll = lines.reduce((a, l) => (l.h.side === "collateral" ? addCents(a, l.usd) : a), 0);
    }
    // A repricing: a held asset whose price was stale at the previous stop
    // gets a newer one, and the step moves its side by REPRICE_SHARE or more.
    if (stop > 0) {
      const before = valued[stop - 1];
      for (const { asset, h } of lines) {
        const was = prevPrice.get(asset);
        const now = priceNow.get(asset);
        if (!was || !now || now.ts <= was.ts) continue;
        if (stop - 1 - was.day <= NEAR_DAYS) continue;
        const step = Math.abs(h.amount * (now.usd - was.usd));
        const sideUsd = h.side === "collateral" ? before.collateral : before.debt;
        if (
          step >= STALE_FLOOR_USD &&
          step >= sideUsd * REPRICE_SHARE &&
          !repricings.some((r) => r.day === stop && r.symbol === h.symbol)
        )
          repricings.push({ day: stop, symbol: h.symbol, from: was.ts });
      }
    }
    // Only what was held at this stop can be repriced at the next.
    prevPrice = priceNow;
    const missing = unreadLive.filter(
      (a) => stop > (lastMove[a.side] ?? Infinity) && !unstated.some((u) => u.side === a.side && u.symbol === a.symbol),
    );
    for (const a of missing) if (!unpricedHere[a.side].includes(a.symbol)) unpricedHere[a.side].push(a.symbol);
    valued.push({ collateral: coll, debt });
    if (unpricedHere.collateral.length || unpricedHere.debt.length) heldUnpriced.set(stop, unpricedHere);
    const here: FlowAssetHeld[] = lines
      .filter(({ h }) => !missing.some((a) => a.side === h.side && a.symbol === h.symbol))
      .map(({ asset, h, usd, p, grown }) => ({
        side: h.side,
        symbol: h.symbol,
        asset,
        amount: h.amount,
        usd,
        ...(p
          ? {
              // The price and its block only on a model in dollars: a unit
              // model's daily prices are in its token's grains.
              priced: {
                day: utcDay(p.ts),
                series: p.series,
                ...(inDollars
                  ? {
                      price: p.usd,
                      block: p.block ?? null,
                      ...(faceSides.has(h.side)
                        ? {
                            face: true as const,
                            ...(p.factorNote ? { factorNote: p.factorNote } : {}),
                          }
                        : {}),
                    }
                  : {}),
              },
            }
          : inDollars || noPrice.has(asset)
            ? { unpriced: true as const }
            : {}),
        ...(grown ? { grown } : {}),
      }));
    heldAt.push(missing.length || unstated.length ? [...here, ...unstated, ...missing] : here);
    if (staleHere.length) stale.set(stop, staleHere);
    if (unsureHere.size) unsure.set(stop, [...unsureHere.values()]);
  }

  // What the collateral reached during each stop: an event day's high where
  // its row states one, else the day's collateral inflow over its events (the
  // day's largest deposit is at least that, and the balance after it at least
  // the deposit).
  const collIn = (c: Record<string, number>) =>
    t.buckets.filter((b) => b.side === "collateral" && b.dir === "in").reduce((s, b) => s + (c[b.key] ?? 0), 0);
  const collateralHigh = valued.map((v) => v.collateral);
  days.forEach((d, i) => {
    const stop = d.day - startDay;
    if (d.noHigh) {
      collateralHigh[stop] = 0;
      return;
    }
    const count = Math.max(1, d.events - (i > 0 ? days[i - 1].events : 0));
    const high = d.collateralHigh ?? (collIn(d.cum) - (i > 0 ? collIn(days[i - 1].cum) : 0)) / count;
    collateralHigh[stop] = Math.max(collateralHigh[stop], high);
  });

  // The live stop in rows: each asset's amount × its live price, shown.
  const read = liveFromRows(
    t.live,
    t.live.assets ??
      liveHeldFromBalances(
        held,
        t.todayPrices,
        heldAt[heldAt.length - 1] ?? [],
        inDollars,
        t.todayBlock,
        startDay + liveStop,
        t.live.old,
      ),
    inDollars,
    (symbol) => {
      const of = [...held].filter(([k, h]) => k.startsWith("collateral:") && h.symbol === symbol);
      return of.length === 1 ? lastPrice(of[0][0].slice("collateral:".length), liveStop) : undefined;
    },
  );
  const end = heldAt.length - 1;
  const without = heldWithout.get(end) ?? [];
  const stated = !fromEvent
    ? read
    : {
        live: { ...t.live, collateralUsd: valued[end].collateral, debtUsd: valued[end].debt },
        rows: heldAt[end],
        without,
        stated: (["collateral", "debt"] as const).filter((x) => [...heldAt[end], ...without].some((h) => h.side === x)),
        unsure: unsure.get(end) ?? [],
      };
  const live = stated.live;
  const liveHeld = stated.rows;
  const liveStated = stated.stated;
  const liveWithout = stated.without;
  const liveUnsure = stated.unsure;
  const last = rows[rows.length - 1];
  const liveDrawn = drawnLive({ live, liveHeld });
  const today = {
    collateral: liveDrawn.collateral + outOf("collateral", last.cum),
    debt: liveDrawn.debt + outOf("debt", last.cum),
  };
  let peak = Math.max(today.collateral, today.debt);
  const sidePeak = { collateral: today.collateral, debt: today.debt };
  let ri = 0;
  for (let stop = 0; stop < liveStop; stop++) {
    while (ri + 1 < rows.length && rows[ri + 1].day <= stop) ri++;
    const c = rows[ri].cum;
    const drawn = drawnHeld({ valued, heldUnpriced }, stop);
    const coll = drawn.collateral + outOf("collateral", c);
    const owed = drawn.debt + outOf("debt", c);
    peak = Math.max(peak, coll, owed);
    sidePeak.collateral = Math.max(sidePeak.collateral, coll);
    sidePeak.debt = Math.max(sidePeak.debt, owed);
  }
  const alone: Partial<Record<FlowSide, FlowUnit>> = {};
  for (const side of ["collateral", "debt"] as const) {
    const keys = new Set(t.buckets.filter((b) => b.side === side).map((b) => b.key));
    const unit = aloneUnit(
      t.sideUnits?.[side] ?? t.unit,
      [...heldAt.flat(), ...liveHeld].filter((h) => h.side === side),
      days.flatMap((d) => (d.legs ?? []).filter((l) => keys.has(l.bucket)).map((l) => l.symbol)),
    );
    if (unit) alone[side] = unit;
  }
  // An exact inflow can exceed its bar where a price fell; the drill-down
  // strip clamps to the bar, so the axis follows the bars alone.
  return {
    ...(t.daysOnly ? { daysOnly: t.daysOnly } : {}),
    ...(t.near ? { near: true as const } : {}),
    ...(t.unit ? { unit: t.unit } : {}),
    ...(t.sideUnits
      ? {
          sideUnits: t.sideUnits,
          sideAxes: { collateral: axisFor(sidePeak.collateral), debt: axisFor(sidePeak.debt) },
        }
      : {}),
    ...(alone.collateral || alone.debt ? { alone } : {}),
    ...(t.secondHeld ? { secondHeld: true as const } : {}),
    ...(t.sinceUnread ? { sinceUnread: t.sinceUnread } : {}),
    buckets: t.buckets,
    rows,
    start,
    hasLegs: days.every((d) => Array.isArray(d.legs)),
    lastDay,
    liveStop,
    lastRests: fromEvent
      ? "event"
      : t.lastFrom === "estimated" || liveHeld.some((r) => r.estimated)
        ? "estimated"
        : "read",
    eventDays,
    ticks: days.flatMap((d, i) => {
      if (stepOnly(i)) return [];
      const prev = days[i - 1];
      const kinds: string[] = [];
      const flow: { into: FlowSide[]; out: FlowSide[] } = { into: [], out: [] };
      for (const b of t.buckets) {
        const word = b.event ?? b.label;
        // An empty event name: a bucket that moves on most events (interest)
        // names none.
        if (!word) continue;
        const now = d.cum[b.key];
        if (now == null || Math.abs(now - (prev?.cum[b.key] ?? 0)) <= 1e-9) continue;
        if (!kinds.includes(word)) kinds.push(word);
        const to = (b.side === "collateral") === (b.dir === "in") ? flow.into : flow.out;
        if (!to.includes(b.side)) to.push(b.side);
      }
      for (const r of d.rates ?? []) kinds.push(RATE_WORD[r]);
      if (d.moves)
        for (const s of ["collateral", "debt"] as const) {
          if (d.moves.into[s] > 0) flow.into.push(s);
          if (d.moves.out[s] > 0) flow.out.push(s);
        }
      const marks = dayMarks(d, prev?.cum, t.buckets);
      return [
        {
          day: d.day - startDay,
          tick: d.tick,
          kinds,
          flow,
          ...(d.byOther ? { byOther: true as const } : {}),
          ...(marks.length > 0 ? { marks } : {}),
        },
      ];
    }),
    repricings,
    changes: t.changes ?? [],
    changesUnavailable: t.changesUnavailable === true,
    activity: t.activity ?? null,
    ...(t.chartAlone ? { chartAlone: true as const } : {}),
    live,
    valued,
    collateralHigh,
    stale,
    unsure,
    unsureFlows,
    daily,
    gapDays: NEAR_DAYS,
    totalEvents: t.totalEvents ?? last.events,
    totalTxs: t.totalTxs ?? last.txs ?? null,
    labels: t.labels ?? { collateral: "Collateral", debt: "Debt" },
    words: t.words ?? {},
    ...(t.addresses ? { addresses: t.addresses } : {}),
    heldAt,
    heldUnpriced,
    heldWithout,
    liveWithout,
    liveHeld,
    liveStated,
    liveUnsure,
    axis: axisFor(peak),
    today,
  };
}

/** The live stop's assets where the ledger names none: the last balances at
 *  today's price, else at the last stop's. */
function liveHeldFromBalances(
  held: Map<string, { symbol: string; side: FlowSide; amount: number }>,
  todayPrices: Record<string, number> | undefined,
  last: FlowAssetHeld[],
  inDollars: boolean,
  todayBlock: number | null | undefined,
  todayDay: number,
  old: readonly string[] = [],
): FlowAssetHeld[] {
  const out: FlowAssetHeld[] = [];
  for (const [key, h] of held) {
    if (!(h.amount > 0)) continue;
    const asset = key.slice(key.indexOf(":") + 1);
    const p = todayPrices?.[asset];
    const prev = last.find((x) => x.side === h.side && x.symbol === h.symbol);
    const priced = typeof p === "number" && p > 0;
    const usd = priced ? h.amount * p : (prev?.usd ?? 0);
    // No price today and none carried from the last stop: the asset has no
    // figure, and the line breaks at the live point (ui-jobs 743).
    const none = inDollars && !priced && (prev == null || prev.unpriced || old.includes(asset));
    // The price row: today's, at its read's block where it names one; else
    // the last stop's price, carried and named with its block, not complete.
    const row = priced
      ? livePriced(p, todayBlock, todayDay * 86_400)
      : !none && prev?.priced?.price != null && !prev.priced.face && !prev.unpriced
        ? { ...prev.priced, carried: true as const }
        : undefined;
    out.push({
      side: h.side,
      symbol: h.symbol,
      amount: h.amount,
      usd,
      ...(row ? { priced: row } : {}),
      ...(none ? { unpriced: true as const } : {}),
    });
  }
  return out;
}

/** A live asset's price row (ui-jobs 743): the price its live figure takes,
 *  at the live read's block where the read names one; `face` for a $1-face
 *  side counted at its current balance. */
export function livePriced(
  price: number,
  block: number | null | undefined,
  nowSec: number,
  o: { face?: boolean; source?: string; balanceBlock?: number | null; carried?: boolean } = {},
): NonNullable<FlowAssetHeld["priced"]> {
  const src = o.source ?? "the live read's price";
  const apart = o.balanceBlock != null && block != null && o.balanceBlock !== block;
  return {
    day: Math.floor(nowSec / 86_400),
    series: false,
    price: o.face ? 1 : price,
    block: block ?? null,
    live: `${block != null ? `${src}, block ${block.toLocaleString("en-US")}` : `${src}, which names no block`}${
      apart ? `; the balance is read at block ${(o.balanceBlock as number).toLocaleString("en-US")}` : ""
    }`,
    ...(apart ? { balanceBlock: o.balanceBlock } : {}),
    ...(o.carried ? { carried: true as const } : {}),
    ...(o.face ? { face: true as const } : {}),
  };
}

/** An asset whose balance today was not read: its side has no figure at the
 *  live stop, nor on a day after the side's last event. */
export const unreadToday = (side: FlowSide, symbol: string): FlowAssetHeld => ({
  side,
  symbol,
  amount: null,
  usd: 0,
  unpriced: true,
  unread: true,
});

/** The live stop's figures from its rows (ui-jobs 743): a side in dollars
 *  is the sum of its assets' shown products, each at its price row
 *  (`livePriced`), to the cent; an asset held with no price row leaves the
 *  side with none ("—"); a price whose read names no block, an earlier
 *  price, or a price read at another block than its balance is not
 *  complete. A unit side keeps the family's figure. */
function liveFromRows(
  live: FlowLive,
  rows: FlowAssetHeld[],
  inDollars: boolean,
  /** A collateral asset's last recorded price, however old. */
  lastPrice: (symbol: string) => number | undefined,
): {
  live: FlowLive;
  rows: FlowAssetHeld[];
  without: SmallHeld[];
  stated: FlowSide[];
  unsure: FlowReason[];
} {
  if (!inDollars) return { live, rows, without: [], stated: [], unsure: live.unsure ?? [] };
  const unsure: FlowReason[] = [];
  const held = (r: FlowAssetHeld) => r.unread || (r.amount ?? 0) > 0 || Math.abs(r.usd) >= 0.005;
  // A held asset with no price row has no figure: its side draws "—", never
  // the family's total in its place.
  rows = rows.map((r) =>
    held(r) && !r.unpriced && !((r.amount ?? 0) > 0 && r.priced?.price != null) ? { ...r, unpriced: true as const } : r,
  );
  // Collateral under a cent with no price: today's figure stands without it.
  const noFigure = rows.filter((r) => r.side === "collateral" && r.unpriced && !r.unread && (r.amount ?? 0) > 0);
  const small = smallWithout(noFigure.map((r) => ({ amount: r.amount as number, last: lastPrice(r.symbol) })));
  if (small) rows = rows.filter((r) => !noFigure.includes(r));
  const sum = (side: FlowSide): number | null => {
    let c = 0;
    for (const r of rows) {
      if (r.side !== side || !held(r)) continue;
      if (r.unpriced) return Number.NaN;
      const p = r.priced!;
      c = addCents(
        c,
        p.face
          ? shownUsd(faceAmount(r.amount as number, p.price as number), 1)
          : shownUsd(r.amount as number, p.price as number),
      );
      // A live price whose read names no block, or an earlier price carried
      // to the live stop: not complete.
      const why = r.estimated
        ? `estimated from its last event: ${r.estimated}`
        : p.face
          ? null
          : p.live == null || p.carried
            ? "at an earlier price: the live read has no price for it."
            : p.block == null
              ? "at the latest read's price, which names no block."
              : p.balanceBlock != null
                ? "at a price read at another block than its balance."
                : null;
      if (why && !unsure.some((u) => u.side === side && u.symbol === r.symbol))
        unsure.push({ side, why, symbol: r.symbol });
    }
    return c;
  };
  const coll = sum("collateral");
  const debt = sum("debt");
  const ok = (v: number | null): v is number => v != null && !Number.isNaN(v);
  return {
    live: {
      ...live,
      collateralUsd: ok(coll) ? coll : live.collateralUsd,
      debtUsd: ok(debt) ? debt : live.debtUsd,
    },
    rows,
    without: small
      ? noFigure.map((r) => ({
          ...r,
          amount: r.amount as number,
          usd: 0,
          unpriced: true as const,
          without: true as const,
        }))
      : [],
    // The sides stated in rows: both, on a model in dollars.
    stated: (["collateral", "debt"] as const).filter((x) => (x === "collateral" ? coll : debt) != null),
    unsure,
  };
}

/** The side a figure's words follow: a second side that is held (`secondHeld`)
 *  is "held", as the first is, and never "owed". */
export const wordSide = (m: { secondHeld?: true } | null | undefined, side: FlowSide): FlowSide =>
  m?.secondHeld ? "collateral" : side;

/** A side's label inside a sentence. Where the second side is held its label
 *  can hold a token's name, which keeps its case ("the pending pETH"); any
 *  other label is `plain`, lowercased unless given. */
export const labelWord = (
  m: { secondHeld?: true; labels: Record<FlowSide, string> },
  side: FlowSide,
  plain = m.labels[side].toLowerCase(),
): string => (m.secondHeld ? m.labels[side].replace(/(?<![\w-])[A-Z][a-z]+(?!\w)/g, (w) => w.toLowerCase()) : plain);

/** Whether anything is held or owed after the last day's events, collateral
 *  its figure stands without included. */
export function holdsAtEnd(m: FlowModel): boolean {
  const end = m.heldAt.length - 1;
  return m.heldWithout.has(end) || (m.heldAt[end] ?? []).some((h) => h.unread || (h.amount ?? 0) > 0);
}

/** Each asset's part of the position at a stop: what is held and owed, and
 *  each bucket's running USD by symbol. */
export function assetsAt(
  m: FlowModel,
  stop: number,
): { held: FlowAssetHeld[]; flows: Map<string, { symbol: string; usd: number }[]> } {
  const isLive = stop >= m.liveStop;
  const upto = isLive ? m.rows.length - 1 : rowAt(m, stop);
  const cells = new Map<string, { bucket: string; symbol: string; usd: number }>();
  for (let i = 0; i <= upto; i++) for (const c of m.rows[i].cells) cells.set(`${c.bucket}|${c.symbol}`, c);
  if (isLive)
    for (const p of m.live.pending ?? []) {
      if (p.usd == null) continue;
      const k = `${p.bucket}|${p.symbol}`;
      const had = cells.get(k);
      cells.set(k, { bucket: p.bucket, symbol: p.symbol, usd: (had?.usd ?? 0) + p.usd });
    }
  const flows = new Map<string, { symbol: string; usd: number }[]>();
  for (const c of cells.values()) {
    if (!(Math.abs(c.usd) >= 0.005)) continue;
    const list = flows.get(c.bucket) ?? [];
    list.push({ symbol: c.symbol, usd: c.usd });
    flows.set(c.bucket, list);
  }
  for (const list of flows.values()) list.sort((a, b) => b.usd - a.usd);
  const day = Math.max(0, Math.min(stop, m.heldAt.length - 1));
  const held = (
    isLive ? [...m.liveHeld, ...m.liveWithout] : [...(m.heldAt[day] ?? []), ...(m.heldWithout.get(day) ?? [])]
  )
    .filter((h) => h.unread || h.usd >= 0.005 || (h.amount ?? 0) > 0)
    .sort((a, b) => b.usd - a.usd);
  return { held, flows };
}

/** Index of the last row on or before the end of day `stop`, or -1. */
function rowAt(m: FlowModel, stop: number): number {
  let lo = 0;
  let hi = m.rows.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (m.rows[mid].day <= stop) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/** Lay exact sources end to end within `total`, then the balancing item.
 *  Each width is clamped to what the bar has left; the value stays signed. */
function sourcesFor(
  exact: FlowSegment[],
  total: number,
  balancing: Pick<FlowSegment, "key" | "label" | "value" | "signed" | "note" | "moves" | "basis">,
): FlowSegment[] {
  let left = Math.max(0, total);
  const out: FlowSegment[] = [];
  for (const s of exact) {
    const w = Math.min(Math.max(0, s.value), left);
    left -= w;
    out.push({ ...s, width: w });
  }
  const w = Math.min(Math.max(0, balancing.value), left);
  out.push({ ...balancing, fill: "estimate", width: w });
  return out;
}

/** Each bucket's legs that carry their parts, and the assets of its
 *  unpriced ones, from a list of legs. */
export interface BucketLegs {
  legs: Record<string, FlowLeg[]>;
  unpriced: Record<string, string[]>;
  /** The lines with a leg left out of their dollars. */
  left?: string[];
  /** Which events those are, by line, where no leg says it. */
  leftBy?: Record<string, LeftOut>;
}

/** What a served row says of its lines, which have no legs. */
export const servedParts = (row: Pick<FlowRow, "unpriced" | "left" | "leftBy">): BucketLegs => ({
  legs: {},
  unpriced: row.unpriced,
  ...(row.left ? { left: row.left } : {}),
  ...(row.leftBy ? { leftBy: row.leftBy } : {}),
});

export function bucketLegs(legs: Iterable<FlowLeg>): BucketLegs {
  const out: BucketLegs = { legs: {}, unpriced: {} };
  for (const l of legs) {
    if (!hasParts(l)) continue;
    (out.legs[l.bucket] ??= []).push(l);
    if (l.leftOut && !out.left?.includes(l.bucket)) (out.left ??= []).push(l.bucket);
    if (isGap(l) && l.symbol) {
      const list = (out.unpriced[l.bucket] ??= []);
      if (!list.includes(l.symbol)) list.push(l.symbol);
    }
  }
  for (const k of out.left ?? []) if (out.legs[k].every((l) => l.usd == null)) out.unpriced[k] = symbolsOf(out.legs[k]);
  return out;
}

/** The legs of the model's rows through row `i`. */
export function rowLegs(m: Pick<FlowModel, "rows">, i: number): FlowLeg[] {
  const out: FlowLeg[] = [];
  for (let k = 0; k <= i && k < m.rows.length; k++) for (const l of m.rows[k].legs) out.push(l);
  return out;
}

/** Where a side's segments read their legs: the lines that have any, each
 *  line's unpriced assets, and the legs themselves, built on first read. */
export interface PartsSource {
  has: (key: string) => boolean;
  legs: (key: string) => FlowLeg[];
  unpriced: Record<string, string[]>;
  left?: string[];
  leftBy?: Record<string, LeftOut>;
}

/** A BucketLegs as a parts source. */
export const partsFrom = (b: BucketLegs): PartsSource => ({
  has: (k) => b.legs[k] != null,
  legs: (k) => b.legs[k] ?? [],
  unpriced: b.unpriced,
  ...(b.left ? { left: b.left } : {}),
  ...(b.leftBy ? { leftBy: b.leftBy } : {}),
});

/** The model's legs through row `i`, read only when a receipt asks. */
function rowParts(m: FlowModel, i: number): PartsSource | undefined {
  if (i < 0) return undefined;
  const row = m.rows[i];
  if (!m.hasLegs) return row.leftBy && partsFrom(servedParts(row));
  let built: BucketLegs | null = null;
  const has = new Set(row.withLegs);
  return {
    has: (k) => has.has(k),
    legs: (k) => (built ??= bucketLegs(rowLegs(m, i))).legs[k] ?? [],
    unpriced: row.unpriced,
    ...(row.left ? { left: row.left } : {}),
    ...(row.leftBy ? { leftBy: row.leftBy } : {}),
  };
}

/** A line's unpriced assets, or a served series' sentence, for its segment. */
const partsOf = (
  parts: PartsSource | undefined,
  key: string,
  served?: string,
): Pick<FlowSegment, "unpriced" | "served" | "leftOut" | "leftOutBy"> => {
  const by = parts?.leftBy?.[key];
  const line = { ...(served ? { served } : {}), ...(by ? { leftOutBy: by } : {}) };
  const unpriced = parts?.unpriced[key];
  if (unpriced?.length) return { ...line, unpriced };
  return parts?.left?.includes(key) ? { ...line, leftOut: true } : line;
};

/** The events a leg adds to its line's dollars, and those it leaves out for
 *  want of a price. */
export function legEvents(l: Pick<FlowLeg, "usd" | "sumOf" | "leftOut">): { added: number; out: number } {
  const events = l.sumOf?.events ?? 1;
  const out = l.leftOut ?? (l.usd == null ? events : 0);
  return { added: events - out, out };
}

/** Where an event card's figures stop: `ts` the last second they cover, `later`
 *  the events of that second they do not, and the card's event. */
export interface LineCut {
  ts: number;
  later: ReadonlySet<string>;
  event: { id: string; ts: number };
}

/** The events a line's legs add, and those left out by asset. An event counts
 *  once on the line and once under each asset left out, however many legs it
 *  has; a leg that stands for several counts them all. */
export function lineEvents(): {
  /** How many events the leg adds; `priced` false counts it whatever its price. */
  add: (l: FlowLeg, event: string | undefined, priced?: boolean) => number;
  out: NonNullable<LineSpan["out"]>;
} {
  const seen = new Set<string>();
  const first = (l: FlowLeg, key: string | undefined) => {
    if (l.sumOf || key == null) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  const out: NonNullable<LineSpan["out"]> = [];
  return {
    out,
    add: (l, event, priced = true) => {
      const n = priced ? legEvents(l) : { added: l.sumOf?.events ?? 1, out: 0 };
      if (n.out > 0 && first(l, event && `${event}|${l.symbol ?? ""}`))
        out.push({ symbol: l.symbol ?? "", events: n.out });
      return n.added > 0 && first(l, event) ? n.added : 0;
    },
  };
}

/** The events a line's dollars add through row `i`, or one asset's on it, each
 *  counted once, and those left out for want of a price; no count where the
 *  rows hold a figure and not its events. `cut` stops at an event card's figures,
 *  and `before` leaves out the card's event. */
export function lineSpan(
  m: Pick<FlowModel, "rows">,
  i: number,
  key: string,
  symbol?: string,
  cut?: LineCut,
  before = false,
): LineSpan {
  let events = 0;
  let first = Infinity;
  let last = -Infinity;
  const counted = lineEvents();
  const add = (n: number, from: number, to: number) => {
    events += n;
    first = Math.min(first, from);
    last = Math.max(last, to);
  };
  for (let k = 0; k <= i && k < m.rows.length; k++) {
    const row = m.rows[k];
    for (const l of row.legs) {
      if (l.bucket !== key || (symbol != null && l.symbol !== symbol) || l.ts == null) continue;
      if (cut && (l.ts > cut.ts || (l.event != null && cut.later.has(l.event)))) continue;
      if (cut && before && l.event === cut.event.id) continue;
      const n = counted.add(l, l.event);
      if (n > 0) add(n, l.ts, l.ts);
    }
    const plain = row.plain?.[symbol == null ? key : `${key}|${symbol}`];
    if (!plain || (cut && plain.first > cut.ts)) continue;
    // A day's part-less events are one count: a day the cut falls in has no split.
    const split =
      cut != null &&
      (plain.last > cut.ts ||
        (plain.last === cut.ts && cut.later.size > 0) ||
        (before && plain.first <= cut.event.ts && plain.last >= cut.event.ts));
    if (split) return { events: null };
    add(plain.events, plain.first, plain.last);
  }
  const left = counted.out.length > 0 ? { out: counted.out } : {};
  if (events > 0) return { events, first, last, ...left };
  return { events: m.rows[Math.min(i, m.rows.length - 1)]?.cum[key] ? null : 0, ...left };
}

/** What a stop's receipts read that its state does not carry, set on the
 *  segments not enumerable, as `withLegs` does. */
function withOperands(
  st: FlowSideState,
  m: FlowModel,
  i: number,
  side: FlowSide,
  unitRows: FlowAssetHeld[] | undefined,
  isLive: boolean,
): FlowSideState {
  const short = isLive ? m.sinceUnread : undefined;
  for (const x of [...st.bar, ...st.sources]) {
    if (short?.keys.includes(x.key)) x.atLeast = short.why;
    // What is held can only be more where the lines cut short all come in.
    if (short && x.fill === "held" && !x.unpriced?.length) {
      const cut = m.buckets.filter((b) => b.side === side && short.keys.includes(b.key));
      if (cut.length > 0 && cut.every((b) => b.dir === "in")) x.atLeast = short.why;
    }
    if ((x.fill === "in" || x.fill === "out") && !x.key.endsWith("-opening"))
      Object.defineProperty(x, "adds", {
        value: (symbol?: string) => lineSpan(m, i, x.key, symbol),
        enumerable: false,
        configurable: true,
      });
    const pending = isLive ? m.live.pending?.filter((p) => p.bucket === x.key) : undefined;
    if (pending?.length || x.atLeast)
      Object.defineProperty(x, "since", {
        value: (symbol?: string): SinceEvents | undefined => {
          if (x.atLeast) return { why: whySentence(x.atLeast) };
          const of = (pending ?? []).filter((p) => symbol == null || p.symbol === symbol);
          if (of.length === 0) return undefined;
          const usd = of.some((p) => p.usd == null) ? null : of.reduce((a, p) => a + (p.usd ?? 0), 0);
          const unit = unitOf(m, side);
          const priced = unit ? of.some((p) => p.symbol !== unit.symbol) : side === "collateral";
          return { usd, priced, from: m.live.pendingFrom };
        },
        enumerable: false,
        configurable: true,
      });
  }
  if (unitRows?.length)
    Object.defineProperty(st.bar[0], "unitRows", { value: unitRows, enumerable: false, configurable: true });
  return st;
}

/** Each line's legs on its segment, read when asked: not enumerable, so a
 *  stop's state stays small and copies of it do not carry them. */
function withLegs(segs: FlowSegment[], parts: PartsSource | undefined): void {
  if (!parts) return;
  for (const x of segs)
    if ((x.fill === "in" || x.fill === "out") && parts.has(x.key))
      Object.defineProperty(x, "legs", { get: () => parts.legs(x.key), enumerable: false, configurable: true });
}

function sideState(
  m: FlowModel,
  side: FlowSide,
  cum: Record<string, number>,
  now: number,
  interest: number | null,
  parts?: PartsSource,
  held?: {
    rows: FlowAssetHeld[];
    unpriced: string[];
    unread?: string[];
    notRead?: true;
    without?: SmallHeld[];
    unseen?: string;
  },
  said?: Pick<FlowSegment, "leaves" | "today">,
): FlowSideState {
  const bs = m.buckets.filter((b) => b.side === side);
  const outs = bs.filter((b) => b.dir === "out");
  const ins = bs.filter((b) => b.dir === "in");
  // With a balance not read, what is held has no bar: the rest would pass for the whole.
  const heldNow = held?.unread?.length ? 0 : Math.max(0, now);
  const served = m.hasLegs ? undefined : m.words.served;
  // A line holding an unpriced leg draws no bar: a gap, its figure "—"
  // (ui-jobs 743); beside it the balancing item has no width either.
  const gap = (k: string) => (parts?.unpriced[k]?.length ?? 0) > 0;
  const anyGap = bs.some((b) => gap(b.key) || parts?.left?.includes(b.key));
  const out = outs.reduce((s, b) => s + (gap(b.key) ? 0 : Math.max(0, cum[b.key] ?? 0)), 0);
  const total = heldNow + out;
  const bar: FlowSegment[] = [
    {
      key: `${side}-held`,
      label: side === "collateral" ? (m.words.held ?? "Still supplied") : m.secondHeld ? "Held" : "Still owed",
      fill: "held",
      // An asset held with no price: the track stays empty beside the "—".
      width: held?.unpriced.length ? 0 : heldNow,
      value: heldNow,
      ...(m.words.heldBasis?.[side] ? { basis: m.words.heldBasis[side] } : {}),
      ...(m.words.priceBasis?.[side] ? { priceBasis: m.words.priceBasis[side] } : {}),
      ...(held?.unpriced.length ? { unpriced: held.unpriced } : {}),
      ...(held?.notRead ? { notRead: true as const } : {}),
      ...(held?.unread?.length ? { unread: held.unread } : {}),
      ...(held?.without?.length ? { without: held.without } : {}),
      ...(held?.unseen ? { unseen: held.unseen } : {}),
      ...said,
    },
    ...outs.map((b) => {
      const v = Math.max(0, cum[b.key] ?? 0);
      return {
        key: b.key,
        label: b.label,
        fill: "out" as const,
        tone: b.tone ?? "exit",
        hatch: b.hatch,
        link: b.link,
        width: gap(b.key) ? 0 : v,
        value: v,
        ...partsOf(parts, b.key, served),
      };
    }),
  ];
  const exact: FlowSegment[] = ins.map((b) => {
    const v = cum[b.key] ?? 0;
    return {
      key: b.key,
      label: b.label,
      fill: "in",
      ...(b.hatch ? { hatch: b.hatch } : {}),
      width: v,
      value: v,
      ...partsOf(parts, b.key, served),
    };
  });
  // The opening stands on the same events as the days after it.
  const lost = side === "debt" ? m.unseenDebt : undefined;
  const openUnpriced = [...(m.opening?.unpriced?.[side] ?? []), ...(lost?.symbols ?? [])];
  const openUnread = (m.opening?.held ?? []).filter((h) => h.side === side && h.unread).map((h) => h.symbol);
  if (m.opening) {
    const v = side === "collateral" ? m.opening.collateral : m.opening.debt;
    exact.unshift({
      key: `${side}-opening`,
      label: `Held on ${longDay(m.opening.ts)}`,
      fill: "in",
      hatch: "rings",
      width: openUnpriced.length ? 0 : v,
      value: v,
      ...(openUnpriced.length ? { unpriced: openUnpriced } : {}),
      ...(lost ? { unseen: lost.why } : {}),
      ...(openUnread.length ? { unread: openUnread } : {}),
      ...(side === "collateral" && m.opening.without ? { without: m.opening.without } : {}),
    });
  }
  const rest = total - exact.reduce((s, x) => s + x.value, 0);
  const oneRest = side === "collateral" ? m.words.rest : undefined;
  const named = m.words.restBySide?.[side];
  const words = {
    ...(m.words.restNote?.[side] ? { note: m.words.restNote[side] } : {}),
    ...(m.words.restMoves?.[side] ? { moves: true as const } : {}),
    ...(m.words.basis?.[side] ? { basis: m.words.basis[side] } : {}),
  };
  const balancing = oneRest
    ? {
        key: interest != null ? `${side}-interest` : `${side}-market`,
        label: oneRest,
        value: interest ?? rest,
        ...words,
      }
    : { key: `${side}-market`, label: named ?? "Market move and interest", value: rest, signed: true, ...words };
  const sources = sourcesFor(exact, total, balancing).map((x) =>
    x.unpriced?.length || ((anyGap || openUnpriced.length > 0) && x.fill === "estimate") ? { ...x, width: 0 } : x,
  );
  withLegs(bar, parts);
  withLegs(sources, parts);
  // The opening's assets, for its receipt.
  const opening = sources.find((x) => x.key === `${side}-opening`);
  if (opening && m.opening) {
    const rows = m.opening.held.filter((h) => h.side === side);
    Object.defineProperty(opening, "heldRows", { value: rows, enumerable: false, configurable: true });
  }
  const estimate = sources.find((x) => x.fill === "estimate");
  if (estimate)
    Object.defineProperty(estimate, "of", {
      value: { whole: total, beside: sources.reduce((a, x) => a + (x === estimate ? 0 : x.value), 0) },
      enumerable: false,
      configurable: true,
    });
  // The held figure's rows, read when its receipt opens.
  if (held) {
    const rows = held.rows.filter((r) => r.side === side);
    Object.defineProperty(bar[0], "heldRows", { get: () => rows, enumerable: false, configurable: true });
  }
  return { now: heldNow, total, out, bar, sources, ...(m.near ? { near: true as const } : {}) };
}

/** What a side's headline prints: what is held or owed, or not a number
 *  where an asset held has no price (ui-jobs 743); the bar keeps `now`. */
export const shownNow = (st: FlowSideState): number => (st.bar[0]?.unpriced?.length ? Number.NaN : st.now);

/** What a segment prints: its value, or not a number where an asset in it has no price. */
export const shownValue = (seg: FlowSegment): number => (seg.unpriced?.length ? Number.NaN : seg.value);

/** Whether a side's outflows leave out an event with no price, by the 7-day rule. */
export const outsShort = (st: FlowSideState): boolean =>
  st.near === true && st.bar.some((s) => s.fill === "out" && (s.unpriced?.length || s.leftOut || s.leftOutBy));

/** A segment's share of its side's bar, in percent. None under the 7-day rule
 *  where the bar is short of an amount with no price. */
export const barShare = (st: FlowSideState, seg: FlowSegment): number | null =>
  !(st.total > 0) || outsShort(st) || (st.near && st.bar[0]?.unpriced?.length) ? null : (seg.value / st.total) * 100;

/** One side's bar and sources for a set of running totals and what is held
 *  or owed, as `stateAt` builds each stop's: the event card's lifetime sum
 *  (lib/shared/flow-focus.ts) reads a side at one event with it. */
export function sideStateFor(
  m: FlowModel,
  side: FlowSide,
  cum: Record<string, number>,
  now: number,
  parts?: BucketLegs,
): FlowSideState {
  return sideState(m, side, cum, now, null, parts ? partsFrom(parts) : undefined);
}

/** The position as of the end of day `stop` (0 = the first event's day), or
 *  at live prices at `m.liveStop`. */
export function stateAt(m: FlowModel, stop: number): FlowState {
  const isLive = stop >= m.liveStop;
  const i = isLive ? m.rows.length - 1 : rowAt(m, stop);
  const row = i >= 0 ? m.rows[i] : null;
  let cum = row?.cum ?? Object.fromEntries(m.buckets.map((b) => [b.key, 0]));
  let parts = rowParts(m, i);
  if (isLive && m.live.pending?.length) {
    cum = { ...cum };
    const pending = new Set<string>();
    const gaps = { ...parts?.unpriced };
    for (const p of m.live.pending) {
      cum[p.bucket] = (cum[p.bucket] ?? 0) + (p.usd ?? 0);
      pending.add(p.bucket);
      if (p.usd == null) gaps[p.bucket] = [...new Set([...(gaps[p.bucket] ?? []), p.symbol])];
    }
    // A pending flow is a raw figure: its line's legs no longer add to it.
    const base = parts;
    if (base) parts = { ...base, has: (k) => !pending.has(k) && base.has(k), unpriced: gaps };
  }
  const vi = Math.min(stop, m.valued.length - 1);
  const v = !isLive && stop >= 0 ? m.valued[vi] : undefined;
  // A past stop's held assets with their prices and blocks (ui-jobs 743).
  // A unit model's figures are its token's: its held segment carries no
  // dollar rows, only the assets with no price.
  const heldOn = (side: FlowSide): Parameters<typeof sideState>[6] => {
    if (!isLive && !(stop >= 0 && m.heldAt[vi])) return undefined;
    const here = isLive ? m.liveHeld : m.heldAt[vi];
    const unpriced = isLive
      ? here.filter((h) => h.side === side && h.unpriced).map((h) => h.symbol)
      : (m.heldUnpriced?.get(vi)?.[side] ?? []);
    if (unitOf(m, side))
      return unpriced.length
        ? {
            rows: [],
            unpriced,
            ...(isLive ? { notRead: true as const } : {}),
            ...(isLive && m.sinceUnread ? { unseen: whySentence(m.sinceUnread.why) } : {}),
          }
        : undefined;
    const why = here.find((h) => h.side === side && h.unreadWhy)?.unreadWhy;
    return {
      rows: isLive ? here.filter((h) => m.liveStated.includes(h.side)) : here,
      unpriced,
      unread: here.filter((h) => h.side === side && h.unread).map((h) => h.symbol),
      ...(why ? { unseen: why } : {}),
      without: side === "debt" ? [] : isLive ? m.liveWithout : (m.heldWithout.get(vi) ?? []),
    };
  };
  const owedOn = () => {
    const of = heldOn("debt");
    const lost = m.unseenDebt;
    if (!lost || (isLive && !lost.live)) return of;
    const and = (xs: readonly string[] = []) => [...new Set([...xs, ...lost.symbols])];
    return { rows: [], ...of, unpriced: and(of?.unpriced), unread: and(of?.unread), unseen: lost.why };
  };
  const unitRows = (side: FlowSide) =>
    unitOf(m, side) ? (isLive ? m.liveHeld : (m.heldAt[vi] ?? [])).filter((h) => h.side === side) : undefined;
  const saidOf = (side: FlowSide) => {
    const leaves = leavesAt(m, stop, side);
    const today = isLive ? m.words.today?.[side] : undefined;
    return { ...(leaves ? { leaves } : {}), ...(today ? { today } : {}) };
  };
  const collNow = isLive ? m.live.collateralUsd : (v?.collateral ?? 0);
  const debtNow = isLive ? m.live.debtUsd : (v?.debt ?? 0);
  return {
    stop: Math.min(stop, m.liveStop),
    isLive,
    count: row?.events ?? 0,
    txs: m.totalTxs == null ? null : (row?.txs ?? 0),
    collateral: withOperands(
      sideState(
        m,
        "collateral",
        cum,
        collNow,
        isLive ? (m.live.collateralInterestUsd ?? null) : null,
        parts,
        heldOn("collateral"),
        saidOf("collateral"),
      ),
      m,
      i,
      "collateral",
      unitRows("collateral"),
      isLive,
    ),
    debt: withOperands(
      sideState(m, "debt", cum, debtNow, null, parts, owedOn(), saidOf("debt")),
      m,
      i,
      "debt",
      unitRows("debt"),
      isLive,
    ),
    stale: isLive ? [] : (m.stale.get(stop) ?? []),
  };
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "5 Feb '26": the timeline's day stamp. */
const dayStampOf = (tsSec: number): string => {
  const d = new Date(tsSec * 1000);
  return `${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(-2)}`;
};

export interface OldPriceNote {
  word: "Old price" | "Repriced";
  lines: string[];
}

/** Each asset and the day its price is of. */
export const oldPriceLine = (stale: readonly Pick<StalePrice, "symbol" | "pricedAt">[], daily: boolean): string =>
  `${daily ? "No newer price recorded" : "Valued at each asset's last event price"}: ${stale
    .map((x) => `${x.symbol} from ${dayStampOf(x.pricedAt)}`)
    .join(", ")}.`;

/** The readout's price label at a stop (rails-ops
 *  reference/lifetime-flows-scrubber.md, "Prices"): "Old price" where a held
 *  asset is on an old price, else "Repriced" on a day that gave one a newer
 *  price; `lines` are its tip, naming each asset and its price's day. Null on
 *  other stops and at the live one. */
export function oldPriceAt(m: FlowModel, stop: number): OldPriceNote | null {
  if (stop < 0 || stop >= m.liveStop) return null;
  const stale = m.stale.get(stop) ?? [];
  const repriced = m.repricings.filter((r) => r.day === stop);
  if (stale.length === 0 && repriced.length === 0) return null;
  const lines = repriced.map((r) => `${r.symbol} repriced on this day, last priced ${dayStampOf(r.from)}.`);
  if (stale.length > 0) lines.push(oldPriceLine(stale, m.daily));
  return { word: stale.length > 0 ? "Old price" : "Repriced", lines };
}

/** The part of a side the page has no amount for at a stop. */
export function leavesAt(m: FlowModel, stop: number, side: FlowSide): FlowLeaves | undefined {
  const at = stop >= m.liveStop ? m.liveUnsure : m.unsure.get(stop);
  const u = at?.find((x) => x.side === side && x.leaves);
  return u && { what: u.leaves!, why: u.why };
}

/** What a side's figures at a stop rest on that the page could not read:
 *  `held`, the held or owed figure there (the line dashed into that day);
 *  `flows`, the flows the bar counts by then. At the live stop the figure is
 *  the live read's, and every reason the history has counts for the flows. */
export function unsureAt(m: FlowModel, stop: number, side: FlowSide): { held: string[]; flows: string[] } {
  const live = stop >= m.liveStop;
  const held = live
    ? m.liveUnsure.filter((u) => u.side === side)
    : (m.unsure.get(stop) ?? []).filter((u) => u.side === side);
  const flows = m.unsureFlows.filter(
    (u) => u.side === side && (live || u.stop <= stop) && !held.some((h) => h.why === u.why && h.symbol === u.symbol),
  );
  const rows = live ? m.liveHeld : (m.heldAt[stop] ?? []);
  const unread = rows.filter((h) => h.side === side && h.unread);
  return {
    held: reasonWords([
      ...unread.map((h) => ({ symbol: h.symbol, why: "not read today, so this side states no figure." })),
      ...held,
    ]),
    flows: reasonWords(flows),
  };
}

/** One sentence per reason, the assets it names first ("WETH and USDC
 *  priced at the day's close: …"). */
function reasonWords(rs: { why: string; symbol?: string }[]): string[] {
  const by = new Map<string, string[]>();
  for (const r of rs) {
    const list = by.get(r.why) ?? [];
    if (r.symbol && !list.includes(r.symbol)) list.push(r.symbol);
    by.set(r.why, list);
  }
  return [...by].map(([why, syms]) =>
    syms.length === 0
      ? why
      : `${syms.length === 1 ? syms[0] : `${syms.slice(0, -1).join(", ")} and ${syms[syms.length - 1]}`} ${why}`,
  );
}

/** The headline's mark at a stop: every reason a side's figure or its bar is
 *  not complete, the held figure's first. */
export const partialAt = (m: FlowModel, stop: number, side: FlowSide): string[] => {
  const u = unsureAt(m, stop, side);
  return [...u.held, ...u.flows];
};

/** "3 Mar 2025": the window's dates. */
export function longDay(tsSec: number): string {
  const d = new Date(tsSec * 1000);
  return `${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** What the debts the events miss leave without a figure. */
export interface UnseenDebtDays {
  why: string;
  symbols: readonly string[];
  /** Today's figure leaves one out as well. */
  live: boolean;
}

/** The model where the live read finds a debt its events do not show. Today's
 *  figure stands where it counts each of them. */
export function withUnseenDebt(m: FlowModel, unseen: Omit<UnseenDebtDays, "live"> | null): FlowModel {
  if (!unseen || !m.buckets.some((b) => b.side === "debt")) return m;
  const owed = new Set(m.liveHeld.filter((h) => h.side === "debt" && !h.unread).map((h) => h.symbol));
  const live = unseen.symbols.some((s) => !owed.has(s));
  const out = { ...m, unseenDebt: { why: unseen.why, symbols: unseen.symbols, live } };
  return live ? { ...out, today: { ...m.today, debt: stateAt(out, m.liveStop).debt.total } } : out;
}

/** The model cut to the stops from `from` (a stop index) to the live one:
 *  each running total less what it stood at when the window opens, the
 *  counts kept whole, and the axis fixed to the window's own bars. What was
 *  held and owed at the close of the day before is `opening`, from the same
 *  replay. `from` at or before 0 returns the model unchanged. */
export function windowModel(m: FlowModel, from: number): FlowModel {
  if (from <= 0 || from >= m.liveStop) return m;
  const base = rowAt(m, from - 1);
  const baseCum: Record<string, number> = base >= 0 ? m.rows[base].cum : {};
  const baseCells = new Map<string, number>();
  for (let i = 0; i <= base; i++) for (const c of m.rows[i].cells) baseCells.set(`${c.bucket}|${c.symbol}`, c.usd);
  const less = (cum: Record<string, number>) =>
    Object.fromEntries(Object.entries(cum).map(([k, v]) => [k, v - (baseCum[k] ?? 0)]));
  const rows = m.rows
    .filter((r) => r.day >= from)
    .map((r) => ({
      ...r,
      day: r.day - from,
      cum: less(r.cum),
      cells: r.cells.map((c) => ({ ...c, usd: c.usd - (baseCells.get(`${c.bucket}|${c.symbol}`) ?? 0) })),
    }));
  if (rows.length === 0) return m;
  // The window's lines hold the window's legs only.
  markLegs(rows);
  const shift = <T extends { day: number }>(xs: T[]) =>
    xs.filter((x) => x.day >= from).map((x) => ({ ...x, day: x.day - from }));
  const outOf = (side: FlowSide, c: Record<string, number>) =>
    m.buckets.filter((b) => b.side === side && b.dir === "out").reduce((s, b) => s + (c[b.key] ?? 0), 0);
  const liveStop = m.liveStop - from;
  const valued = m.valued.slice(from);
  const last = rows[rows.length - 1];
  const liveDrawn = drawnLive(m);
  const today = {
    collateral: liveDrawn.collateral + outOf("collateral", last.cum),
    debt: liveDrawn.debt + outOf("debt", last.cum),
  };
  let peak = Math.max(today.collateral, today.debt);
  const sidePeak = { collateral: today.collateral, debt: today.debt };
  let ri = 0;
  for (let stop = 0; stop < liveStop; stop++) {
    while (ri + 1 < rows.length && rows[ri + 1].day <= stop) ri++;
    const c = rows[ri].day <= stop ? rows[ri].cum : {};
    const drawn = drawnHeld(m, stop + from);
    const coll = drawn.collateral + outOf("collateral", c);
    const owed = drawn.debt + outOf("debt", c);
    peak = Math.max(peak, coll, owed);
    sidePeak.collateral = Math.max(sidePeak.collateral, coll);
    sidePeak.debt = Math.max(sidePeak.debt, owed);
  }
  const before = m.valued[from - 1];
  const baseRow = base >= 0 ? m.rows[base] : null;
  return {
    ...m,
    rows,
    start: m.start + from * DAY_MS,
    lastDay: m.lastDay - from,
    liveStop,
    eventDays: m.eventDays.filter((d) => d >= from).map((d) => d - from),
    ticks: shift(m.ticks),
    repricings: shift(m.repricings),
    valued,
    collateralHigh: m.collateralHigh.slice(from),
    stale: new Map([...m.stale].filter(([d]) => d >= from).map(([d, v]) => [d - from, v])),
    unsure: new Map([...m.unsure].filter(([d]) => d >= from).map(([d, v]) => [d - from, v])),
    // A reason before the window stands from its opening: the bars there count what it left.
    unsureFlows: m.unsureFlows.map((u) => ({ ...u, stop: Math.max(0, u.stop - from) })),
    heldAt: m.heldAt.slice(from),
    heldUnpriced: new Map([...m.heldUnpriced].filter(([k]) => k >= from).map(([k, v]) => [k - from, v])),
    heldWithout: new Map([...m.heldWithout].filter(([k]) => k >= from).map(([k, v]) => [k - from, v])),
    axis: axisFor(peak),
    ...(m.sideAxes ? { sideAxes: { collateral: axisFor(sidePeak.collateral), debt: axisFor(sidePeak.debt) } } : {}),
    today,
    opening: {
      ts: (m.start + from * DAY_MS) / 1000,
      collateral: before?.collateral ?? 0,
      debt: before?.debt ?? 0,
      held: m.heldAt[from - 1] ?? [],
      ...(m.heldUnpriced.has(from - 1) ? { unpriced: m.heldUnpriced.get(from - 1) } : {}),
      ...(m.heldWithout.has(from - 1) ? { without: m.heldWithout.get(from - 1) } : {}),
      events: baseRow?.events ?? 0,
      txs: baseRow?.txs ?? null,
    },
  };
}

/** The event day before `stop`, or 0 when there is none. */
export function prevEventDay(m: FlowModel, stop: number): number {
  let t = 0;
  for (const d of m.eventDays) if (d < stop) t = d;
  return t;
}

/** The event day after `stop`, or the live stop after the last one. */
export function nextEventDay(m: FlowModel, stop: number): number {
  for (const d of m.eventDays) if (d > stop) return d;
  return m.liveStop;
}

/** Unix seconds of the start of day `stop`. */
export const dayStart = (m: FlowModel, stop: number): number => (m.start + stop * DAY_MS) / 1000;

/** "$123K" · "$5.5K" · "$363" · "$1.2M" · "$1.89B" · "−$5K" · "$0.17": cents
 *  under $1 as the overview prints them (`formatCompactUsd`), with no sign
 *  under one cent, whole dollars
 *  under $1K, one decimal under $10K, whole thousands under $1M, one decimal
 *  of millions under $1B, then billions to two decimals with a trailing zero
 *  dropped ("$1.0B", "$1.5B", "$1.89B"). */
export function formatFlowUsd(v: number, unit?: FlowUnit): string {
  if (unit) return formatFlowToken(v, unit);
  // A figure with no price (not a number) prints no figure (ui-jobs 743).
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  const sign = v < 0 && a >= 0.01 ? "−" : "";
  let body: string;
  if (a < 0.995) return a < 1e-6 ? "$0" : sign + formatCompactUsd(a);
  if (a >= 999_950_000) body = `$${(a / 1e9).toFixed(2).replace(/(\.\d)0$/, "$1")}B`;
  else if (a >= 1_000_000) body = `$${(a / 1_000_000).toFixed(1)}M`;
  else if (a >= 9_999.5) body = `$${Math.round(a / 1_000)}K`;
  else if (a >= 999.5) body = `$${(a / 1_000).toFixed(1)}K`;
  else body = `$${Math.round(a)}`;
  return sign + body;
}

/** "211 thousand dollars" — a figure for a screen reader. */
export function spokenUsd(v: number, unit?: FlowUnit): string {
  if (unit) return spokenToken(v, unit);
  if (!Number.isFinite(v)) return "no figure";
  const a = Math.abs(v);
  const sign = v < 0 ? "minus " : "";
  if (a >= 999_950_000) return `${sign}${(a / 1e9).toFixed(2).replace(/(\.\d)0$/, "$1")} billion dollars`;
  if (a >= 1_000_000) return `${sign}${(a / 1_000_000).toFixed(1)} million dollars`;
  if (a >= 1_000) return `${sign}${Math.round(a / 1_000)} thousand dollars`;
  if (a >= 1e-6 && a < 0.995) return a < 0.01 ? "under 1 cent" : `${sign}${Math.round(a * 100)} cents`;
  return `${sign}${Math.round(a)} dollars`;
}

// ── A token axis ────────────────────────────────────────────────────────────
// A family that states its flows in a token (Morpho, in each market's loan
// token) sets `FlowTimeline.unit`: every figure in the model is that token in
// units of 10^-scale (grains), so the whole-unit rounding the sums use
// (lib/shared/flows-sum.ts) rounds to the token's printed decimals and the
// printed lines still add to the printed total.

/** A side's token: its own where the sides have none in common
 *  (`FlowTimeline.sideUnits`), else the model's. */
/** The unit the value pane's line is drawn in: each side's token where the
 *  sides have none in common, the model's token, else USD. */
export const lineUnitWords = (m: Pick<FlowModel, "unit" | "sideUnits"> | null | undefined): string =>
  m?.sideUnits ? `${m.sideUnits.collateral.symbol} and ${m.sideUnits.debt.symbol}` : (m?.unit?.symbol ?? "USD");

export const unitOf = (m: Pick<FlowModel, "unit" | "sideUnits" | "alone">, side: FlowSide): FlowUnit | undefined =>
  m.alone?.[side] ?? m.sideUnits?.[side] ?? m.unit;

/** A side's bar axis: its own where the sides have no common unit, else the
 *  shared one. */
export const sideAxis = (m: Pick<FlowModel, "axis" | "sideAxes">, side: FlowSide): { max: number; ticks: number[] } =>
  m.sideAxes?.[side] ?? m.axis;

/** Grains to the token. */
export const unitAmount = (v: number, unit: FlowUnit): number => v / 10 ** unit.scale;

/** "12.3K USDC" · "4.21 WETH" · "0.0315 WBTC": the token at about three
 *  significant digits, thousands and millions shortened as the dollars are. */
export function formatFlowToken(v: number, unit: FlowUnit, symbol = true): string {
  if (!Number.isFinite(v)) return "—";
  const x = unitAmount(v, unit);
  const a = Math.abs(x);
  const sign = x < 0 && a >= 0.5 / 10 ** unit.scale ? "−" : "";
  let body: string;
  if (a >= 999_950_000) body = `${(a / 1e9).toFixed(2).replace(/(\.\d)0$/, "$1")}B`;
  else if (a >= 1_000_000) body = `${(a / 1_000_000).toFixed(1)}M`;
  else if (a >= 9_999.5) body = `${Math.round(a / 1_000)}K`;
  else if (a >= 999.5) body = `${(a / 1_000).toFixed(1)}K`;
  else if (a >= 99.95) body = `${Math.round(a)}`;
  else if (a >= 9.995) body = a.toFixed(1);
  else if (a >= 0.9995) body = a.toFixed(2);
  else if (a === 0) body = "0";
  else body = numberText(a, { maximumSignificantDigits: 3 });
  return `${sign}${body}${symbol ? ` ${unit.symbol}` : ""}`;
}

/** "12 thousand USDC" — a token figure for a screen reader. */
export function spokenToken(v: number, unit: FlowUnit): string {
  if (!Number.isFinite(v)) return "no figure";
  const x = unitAmount(v, unit);
  const a = Math.abs(x);
  const sign = x < 0 ? "minus " : "";
  if (a >= 999_950_000) return `${sign}${(a / 1e9).toFixed(2).replace(/(\.\d)0$/, "$1")} billion ${unit.symbol}`;
  if (a >= 1_000_000) return `${sign}${(a / 1_000_000).toFixed(1)} million ${unit.symbol}`;
  if (a >= 1_000) return `${sign}${Math.round(a / 1_000)} thousand ${unit.symbol}`;
  return `${sign}${formatFlowToken(Math.abs(v), unit, false)} ${unit.symbol}`;
}

/** The scale that prints a token axis at about five significant digits of
 *  its largest figure, `peak` in tokens. */
export function unitScaleFor(peak: number): number {
  if (!(peak > 0)) return 2;
  return Math.max(0, Math.min(8, 4 - Math.floor(Math.log10(peak))));
}
