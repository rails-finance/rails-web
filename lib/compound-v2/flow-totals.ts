// A Compound V2 account's life added up by the server
// (`/api/compound-v2/flows/daily?part=totals`), as the overview and the
// Explanation read it in place of a replay of every event
// (lib/shared/ctoken-life.ts, components/shared/lifetime-flows-busy.tsx). Every
// stored price is behind it, where the page's own replay asks for at most 400.
// Pure.

import type { CompoundV2FlowsFacts } from "@/hooks/useCompoundV2Flows";
import type { FlowsTotalsData } from "@/components/shared/lifetime-flows-busy";
import type { CTokenLife } from "@/lib/shared/ctoken-life";
import { cameInWords } from "@/lib/shared/came-in-words";
import { CT, ctokenFlowBuckets } from "@/lib/shared/ctoken-flows";
import type { FlowSums, HeldNow } from "@/lib/shared/flow-sums";
import type { LiquidationStory } from "@/lib/shared/ctoken-liquidation-story";
import type { SidePeakResult } from "@/lib/shared/flows-peak";
import { formatFlowUsd, type FlowSide, type FlowWords } from "@/lib/shared/flows-timeline";
import { roundTurnover } from "@/lib/shared/flows-busy";
import { shownUsd } from "@/lib/shared/shown-usd";
import { highUnknown, leftOutWords, listWords, NO_FIGURE, TURNOVER_LEFT_OUT } from "@/lib/shared/flows-sum";
import { withBalancePeaks, type PeakLine } from "@/lib/shared/ctoken-peaks";
import { COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";

type Line =
  | "supplied"
  | "received"
  | "seized-in"
  | "earned"
  | "withdrawn"
  | "sent"
  | "seized"
  | "borrowed"
  | "accrued"
  | "repaid"
  | "liquidated";

interface Peak {
  peak: {
    day: number;
    usd: number;
    /** `store`: the price is the daily store's, else an event's own. `grown`:
     *  the balance grew by its market's index from its last event. */
    rows: [
      market: string,
      balance: number,
      price: number,
      priceDay: number,
      block: number,
      store: 0 | 1,
      grown: [recorded: number, day: number, anchor: number, index: number] | null,
    ][];
    /** Collateral worth under a cent with no price that stands: the figure is
     *  without it (`smallWithout`, near-price.ts). */
    without?: [market: string, balance: number][];
  } | null;
  /** Markets held at some close with no price by then. */
  unpriced: string[];
}

export interface CompoundV2Totals {
  /** `usd` is null where an event behind it has no price within 7 days, its priced
   *  part in `pricedLines`. */
  lines: [line: Line, market: string, tokens: number, usd: number | null, events: number, unpriced: number][];
  pricedLines?: [line: Line, market: string, usd: number][];
  /** Events by the price they are valued at. */
  priced: { own: number; nearest: number; none: number };
  /** Events before the oracle priced in dollars. */
  ethEra: number;
  /** The last life; a dollar figure is null where an event behind it has no
   *  price. */
  life: {
    from: number;
    to: number | null;
    reopened: boolean;
    borrowed: boolean;
    paid: number | null;
    earned: number | null;
    seized: number | null;
    liquidations: number;
  } | null;
  /** The first and last priced event behind each line, Unix seconds; absent from
   *  a backend that does not say. */
  lineDates?: [line: Line, market: string, first: number, last: number][];
  /** The priced events behind each of the last life's figures; one with none has
   *  no entry. */
  lifeDates?: Partial<Record<"paid" | "earned" | "seized", [first: number, last: number, events: number]>>;
  /** The most of each market held and owed, in base units; a supply is null
   *  where one of its events has no rate. */
  peaks: [market: string, supply: string | null, debt: string][];
  /** A closed account's: what each side was worth on its best day. */
  peakValues: { collateral: Peak; debt: Peak } | null;
  /** The same two since a closed account was last opened: null where it was
   *  opened once, absent from a backend that does not say. */
  lastLifePeaks?: Pick<CompoundV2Totals, "peaks" | "peakValues"> | null;
  /** The most the collateral was worth, within a day too: over the days that have
   *  a price for all of it. */
  collateralHigh: number | null;
  /** The days that do not, and the markets behind them. */
  highLeftOut?: { days: number; assets: string[] };
  /** Each liquidation, and the owner's own repayment of the rest. */
  stories: [
    at: number,
    market: string,
    repaid: number,
    debtBefore: number | null,
    rest: [amount: number, after: number, borrowedSince: number] | null,
  ][];
}

const ZERO = BigInt(0);

const symbolOf = (market: string) => COMPOUND_V2_MARKET_BY_KEY[market]?.symbol ?? market.toUpperCase();

const IN: Record<FlowSide, ReadonlySet<Line>> = {
  collateral: new Set(["supplied", "received", "seized-in", "earned"]),
  debt: new Set(["borrowed", "accrued"]),
};

export function compoundV2TotalsLife(t: CompoundV2Totals): CTokenLife | null {
  const { life, lifeDates } = t;
  // The server leaves out a figure with no priced events, so one it leaves out has 0.
  const span = (key: "paid" | "earned" | "seized") => {
    const [first, last, events] = lifeDates?.[key] ?? [];
    return { events: events ?? 0, first, last };
  };
  return (
    life && {
      ...life,
      paid: life.paid ?? "unpriced",
      earned: life.earned ?? "unpriced",
      seized: life.seized ?? "unpriced",
      ...(lifeDates ? { spans: { paid: span("paid"), earned: span("earned"), seized: span("seized") } } : {}),
    }
  );
}

export function compoundV2TotalsStories(t: CompoundV2Totals): LiquidationStory[] {
  return t.stories.map(([at, market, repaid, debtBefore, rest]) => ({
    at,
    symbol: symbolOf(market),
    repaid,
    debtBefore,
    ownerRepaidRest: rest && { amount: rest[0], afterSeconds: rest[1], borrowedSince: rest[2] },
  }));
}

/** A reopened account's peaks since it was last opened, the life `life` tells.
 *  Null where the backend has none, or not all of them: the whole history's
 *  stand, amounts and dollars together. */
export function compoundV2LastPeaks(t: CompoundV2Totals) {
  const last = t.lastLifePeaks;
  return last?.peakValues &&
    last.peaks.length > 0 &&
    last.peaks.every(([, supply]) => supply != null) &&
    t.life?.reopened
    ? last
    : null;
}

/** The view's peak lines at the balances' peaks: since the account was last
 *  opened where those are known, in the markets it then held. */
export function compoundV2PeakLines<L extends PeakLine>(
  t: CompoundV2Totals,
  lines: readonly L[],
  side: "supply" | "debt",
): L[] {
  const last = compoundV2LastPeaks(t);
  const peaks = compoundV2TotalsBalances(last ?? t);
  return withBalancePeaks(
    last ? lines.filter((l) => (peaks.get(l.market)?.[side] ?? ZERO) > ZERO) : lines,
    peaks,
    side,
  );
}

/** Each side's best day, for the closed card's dropdown (flows-peak.ts); null
 *  where the answer has none, as on an open account. */
export function compoundV2TotalsPeaks(t: CompoundV2Totals): Record<FlowSide, SidePeakResult> | null {
  const { peaks, peakValues } = compoundV2LastPeaks(t) ?? t;
  if (!peakValues) return null;
  const of = (side: FlowSide): SidePeakResult => {
    const { peak, unpriced } = peakValues[side];
    return {
      peak: peak && {
        day: peak.day,
        usd: peak.usd,
        rows: peak.rows.map(([market, amount, price, day, block, store, grown]) => ({
          side,
          symbol: symbolOf(market),
          asset: market,
          amount,
          usd: shownUsd(amount, price),
          priced: { day, series: store === 1, price, block: block || null },
          ...(grown
            ? {
                grown: {
                  recorded: grown[0],
                  recordedDay: grown[1],
                  anchor: grown[2],
                  index: grown[3],
                  indexDay: peak.day,
                  basis: "ctoken-rows" as const,
                },
              }
            : {}),
        })),
        ...(peak.without?.length
          ? {
              without: peak.without.map(([market, amount]) => ({
                side,
                symbol: symbolOf(market),
                asset: market,
                amount,
                usd: 0,
                unpriced: true as const,
                without: true as const,
              })),
            }
          : {}),
      },
      unpriced: unpriced.map(symbolOf),
      unmatched: [],
      stated: peaks.some(([, supply, debt]) => (side === "collateral" ? supply !== "0" : debt !== "0")),
    };
  };
  return { collateral: of("collateral"), debt: of("debt") };
}

/** Each market's peaks in base units, as `balancePeaks` gives them. */
export function compoundV2TotalsBalances(
  t: Pick<CompoundV2Totals, "peaks">,
): Map<string, { supply: bigint | null; debt: bigint }> {
  return new Map(
    t.peaks.map(([market, supply, debt]) => [
      market,
      { supply: supply == null ? null : BigInt(supply), debt: BigInt(debt) },
    ]),
  );
}

/** Each line over every market, as the bars add it. */
function compoundV2Sums(t: CompoundV2Totals): FlowSums {
  const priced = new Map(t.pricedLines?.map(([line, market, usd]) => [`${line}|${market}`, usd]));
  const sums: Record<string, number | null> = {};
  for (const [line, market, , usd, events, unpriced] of t.lines) {
    const key = CT[line === "seized-in" ? "seizedIn" : line];
    const part = usd ?? (unpriced < events ? priced.get(`${line}|${market}`) : undefined);
    sums[key] = part == null ? (sums[key] ?? null) : (sums[key] ?? 0) + part;
  }
  return sums;
}

/** The Explanation's facts. `borrower`: some event of the life moved debt. */
export function compoundV2TotalsFacts(
  t: CompoundV2Totals,
  o: {
    borrower: boolean;
    estimated: boolean;
    held: HeldNow | null;
    unread: CompoundV2FlowsFacts["unread"];
    fixed: Record<string, boolean> | undefined;
  },
): CompoundV2FlowsFacts {
  const events = (line: Line) => t.lines.filter((l) => l[0] === line).reduce((n, l) => n + l[4], 0);
  return {
    borrower: o.borrower,
    priced: t.priced.own,
    nearest: t.priced.nearest,
    nearestWhy: "stored",
    ...(t.priced.none > 0 ? { noFigure: t.priced.none } : {}),
    ethEra: t.ethEra,
    liquidations: t.stories.length,
    transfersIn: events("received"),
    transfersOut: events("sent"),
    seizedAsLiquidator: events("seized-in"),
    sums: compoundV2Sums(t),
    estimated: o.estimated,
    held: o.held,
    unread: o.unread,
    fixed: [...new Set(t.lines.filter((l) => o.fixed?.[l[1]]).map((l) => symbolOf(l[1])))],
    between: "store",
  };
}

/** What each side is worth today by the live read; null where a balance or a
 *  price of it is missing. */
export function heldOf(
  live: Record<string, { supply: number | null; debt: number | null; price: number | null }>,
): HeldNow {
  const side = (of: "supply" | "debt") =>
    Object.values(live).reduce<number | null>((sum, m) => {
      const amount = m[of];
      if (sum == null || amount == null || (amount > 0 && m.price == null)) return null;
      return sum + (amount > 0 ? shownUsd(amount, m.price!) : 0);
    }, 0);
  return { collateral: side("supply"), debt: side("debt") };
}

/** What the collateral is worth today, and the markets the account supplies
 *  that have no price: with one of those the worth is not known. Null where
 *  the live read is not in hand, or left a supply out. */
export function collateralNow(
  live: Record<string, { supply: number | null; price: number | null }> | null,
  symbolOf: (market: string) => string,
): { usd: number; unpriced: string[] } | null {
  if (!live) return null;
  const held: [string, { supply: number; price: number | null }][] = [];
  for (const [k, { supply, price }] of Object.entries(live)) {
    if (supply == null) return null;
    if (supply > 0) held.push([k, { supply, price }]);
  }
  return {
    usd: held.reduce((sum, [, m]) => sum + m.supply * (m.price ?? 0), 0),
    unpriced: held.flatMap(([k, m]) => (m.price == null ? [symbolOf(k)] : [])),
  };
}

/** The Explanation's totals. The turnover is over the most the collateral was
 *  worth, today among it (`now`), so it is stated only where that is known. */
export function compoundV2TotalsData(
  t: CompoundV2Totals,
  o: { borrower: boolean; txs: number; now: ReturnType<typeof collateralNow>; words: FlowWords },
): FlowsTotalsData {
  const pricedPart = new Map(t.pricedLines?.map(([line, market, v]) => [`${line}|${market}`, v]));
  const into = (side: FlowSide) => t.lines.filter((l) => IN[side].has(l[0]));
  const usd = (side: FlowSide) =>
    into(side).reduce((sum, l) => sum + (l[3] ?? pricedPart.get(`${l[0]}|${l[1]}`) ?? 0), 0);
  // The lines that hold something, named as the chart names them.
  const cameIn = (side: FlowSide) => {
    const priced = into(side).filter((l) => (l[3] ?? pricedPart.get(`${l[0]}|${l[1]}`) ?? 0) > 0);
    const held = new Set((priced.length > 0 ? priced : into(side)).map((l) => `ct-${l[0]}`));
    return cameInWords(
      ctokenFlowBuckets({ brand: "Compound", receipt: "cToken" }).filter((b) => held.has(b.key)),
      side === "debt" ? "borrowed" : "supplied",
    );
  };
  // Events with no price are left out; a side with no other has no figure.
  const left = (side: FlowSide) => leftOutWords(into(side).map((l) => ({ symbol: symbolOf(l[1]), events: l[5] })));
  const gap = (side: FlowSide) => left(side) !== "" && into(side).every((l) => l[5] >= l[4]);
  const beside = (side: FlowSide) => (gap(side) ? "" : left(side));
  const deposited = usd("collateral");
  const borrowed = usd("debt");
  const span = (side: FlowSide) => {
    const dates = (t.lineDates ?? []).filter((l) => IN[side].has(l[0]));
    return {
      events: into(side).reduce((n, l) => n + l[4] - l[5], 0),
      ...(dates.length > 0
        ? { first: Math.min(...dates.map((l) => l[2])), last: Math.max(...dates.map((l) => l[3])) }
        : {}),
      leftOut: left(side) || undefined,
    };
  };
  const unpriced = o.now?.unpriced ?? [];
  const noHigh = t.highLeftOut?.days ? t.highLeftOut.assets.map(symbolOf) : [];
  const unknown = noHigh.length > 0 && t.collateralHigh == null;
  const high = !o.now || unknown || unpriced.length > 0 ? 0 : Math.max(o.now.usd, t.collateralHigh ?? 0);
  const ratio = high > 0 ? deposited / high : 0;
  return {
    deposited: gap("collateral") ? NO_FIGURE : formatFlowUsd(deposited),
    borrowed: !o.borrower ? null : gap("debt") ? NO_FIGURE : borrowed > 0.5 ? formatFlowUsd(borrowed) : null,
    txs: o.txs,
    unit: "transaction",
    turnover: left("collateral") === "" && ratio >= 2 ? roundTurnover(ratio) : null,
    ...(!o.now
      ? { turnoverWhy: "How many times it turned over is not stated: today’s balances have not been read." }
      : unpriced.length > 0
        ? {
            turnoverWhy: `How many times it turned over is not stated: ${listWords(unpriced)} ${unpriced.length > 1 ? "have" : "has"} no price today.`,
          }
        : left("collateral") !== ""
          ? { turnoverWhy: TURNOVER_LEFT_OUT }
          : unknown
            ? { turnoverWhy: highUnknown([...new Set(noHigh)]) }
            : noHigh.length > 0
              ? { turnoverPart: true as const }
              : {}),
    since: null,
    priced: o.words.throughput ?? "each at the oracle price at its block",
    cameIn: { collateral: cameIn("collateral"), debt: cameIn("debt") },
    formula: o.words.throughputFormula ?? "Σ amount × price at block",
    depositedSpan: span("collateral"),
    borrowedSpan: span("debt"),
    ...(beside("collateral") ? { depositedLeft: beside("collateral") } : {}),
    ...(o.borrower && beside("debt") ? { borrowedLeft: beside("debt") } : {}),
  };
}
