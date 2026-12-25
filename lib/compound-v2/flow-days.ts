// A Compound V2 account's days with events, as the server counts them
// (`/api/compound-v2/flows/daily?part=strip`), and the scrubber they draw while
// the page reads the history behind the charts. Pure.

import type { FlowDayRow, FlowTimeline, FlowWords } from "@/lib/shared/flows-timeline";

type DayKind = "collateral" | "debt" | "both" | "liquidation";

/** One day: its number, the events and transactions so far, what it moved,
 *  1 where another account acted, the day's movements [collateral in, out,
 *  debt borrowed, repaid], and its last event's block and second. */
export type CompoundV2Day = [
  day: number,
  events: number,
  kind: DayKind,
  txs: number,
  byOther: 0 | 1,
  moves: [collateralIn: number, collateralOut: number, borrowed: number, repaid: number],
  block: number,
  at: number,
];

export interface CompoundV2Days {
  totalEvents: number;
  days: CompoundV2Day[];
  /** `lastDebtBlock`: of the last event that moved the market's debt, or null. */
  markets: { market: string; firstAt: number; lastDebtBlock: number | null }[];
  /** The last event that moved debt was a liquidation. */
  endedInLiquidation: boolean;
}

/** What a card's figures need of the whole life, beside its own stretch: each
 *  market, in the order the account entered them, and the first day. */
export type CompoundV2Life = Pick<CompoundV2Days, "markets"> & { from: number };

/** Null for an account with no event. */
export const compoundV2LifeOf = (d: CompoundV2Days): CompoundV2Life | null =>
  d.days.length > 0 ? { markets: d.markets, from: d.days[0][0] } : null;

/** A day's marks, with no amount. */
export const compoundV2DayRow = ([day, events, tick, txs, byOther, moves]: CompoundV2Day): FlowDayRow => {
  const [collateralIn, collateralOut, borrowed, repaid] = moves;
  return {
    day,
    events,
    tick,
    txs,
    ...(byOther ? { byOther: true as const } : {}),
    cum: {},
    balances: [],
    prices: [],
    moves: {
      into: { collateral: collateralIn, debt: repaid },
      out: { collateral: collateralOut, debt: borrowed },
    },
  };
};

/** The days as a flow history that carries no amount; null where they fall on
 *  one day, which the page draws by its prices. `now` in seconds. */
export function compoundV2DaysTimeline(
  got: CompoundV2Days,
  o: { open: boolean; now: number; words: FlowWords },
): FlowTimeline | null {
  if (got.days.length < 2) return null;
  const last = got.days[got.days.length - 1][0];
  return {
    daysOnly: { open: o.open },
    buckets: [],
    days: got.days.map(compoundV2DayRow),
    live: { collateralUsd: 0, debtUsd: 0 },
    today: o.open ? Math.max(Math.floor(o.now / 86_400), last + 1) : last + 1,
    totalEvents: got.totalEvents,
    words: o.words,
  };
}
