// The Lifetime flows chart's health view (rails-ops
// reference/lifetime-price-chart.md, rulings 2, 7 and 15; ui-jobs 328, steps 4
// and 5): the position's health factor per day, and each held asset's
// liquidation level. One function for every family whose card works a health
// factor from per-asset collateral factors (the Aave V3 Pools and Aave V4,
// Compound V3, Compound V2 and Moonwell; MakerDAO, Fluid and Dolomite in
// their cards' ratios). A family names its oracle, the
// contract whose factors it reads, the chain and its words (`HealthSource`),
// and hooks/useFlowsHealth.ts reads its factors through the family's reader.
//
// RULES.
// - A day's health factor is Σ collateral × price × factor ÷ Σ debt × price
//   (× the read's debt factor where it gives one, Dolomite's 1 + premium):
//   the balances the flows replay holds at the day's close (grown by the
//   indexes between events), each asset at the day's price (the last
//   recorded on or before the day), and the factors of the read at the day's
//   last event, or of the last read before it. A read gives each asset a
//   factor: 0 where its supply backs no debt. Days before the first read take
//   that read's factors and draw by the sparse rule (every segment dotted). A
//   day with no debt, or with a held asset unpriced or absent from the read,
//   has no point; but collateral with no price that is worth under a cent
//   (`smallWithout`, near-price.ts) is left out where the day's debt is worth
//   WITHOUT_DEBT_MIN or more, and the receipt names it. That can only lower the
//   figure, by an amount that could show against a smaller debt. On an open position
//   today's point is the card's health factor.
//   A read that was missed (`missed`) leaves its stretch without a point, from
//   its day to the next read's, and from the first day where it is the
//   earliest: the read before it is never carried over it. Today's point there
//   is the card's own figures alone.
// - The health view's line is 1: the position is liquidatable below it.
// - An asset's level is the family's rule (`HealthSource.levels`); by
//   default the price at which the health factor reaches 1 with every other
//   balance and price held at the day's (ruling 7), for a debt asset the debt
//   price that reaches it (`basketLevels`). A level at or below zero, or more
//   than LEVEL_REACH times above or below the day's price (a dust debt's), has
//   no point. A timeline in grains of a token unit has its levels drawn in
//   the unit.
// - A family whose card states a ratio against a line (`HealthSource.ratio`:
//   MakerDAO's collateral ratio against its minimum, Fluid's position ratio
//   against its threshold) draws that ratio, worked from the health factor
//   and the read's `line` (factor 1 ÷ mat for Maker, the threshold for
//   Fluid), and its line is the read's in force on the day, the card's today.
//   A ratio view may carry a second line short of it from each read's
//   `warn` (f(x)'s rebalance ratio), with each collateral's level there.
// - A family whose prices are its events' (`HealthSource.stepped`: Morpho,
//   f(x)) draws a day with no event of the position's dotted: its point rests on
//   the last event's price.
//
// Pure: tested offline in scripts/verify/verify-lifetime-flows-state.ts.

import { grownBalance, type FlowSide, type FlowTimeline } from "@/lib/shared/flows-timeline";
import type { ProvInput, ReceiptNote } from "@/components/shared/provenance";
import type { DayObs, PriceLevel, PriceMarks, PricePoint, PriceSeries } from "@/lib/shared/price-series";
import { smallWithout } from "@/lib/shared/near-price";
import { listWords, smallAmountText } from "@/lib/shared/flows-sum";
import { amountText, priceText, shownPrice } from "@/lib/shared/shown-usd";
import { numberText } from "@/lib/utils/format";
import { HF_CAP } from "@/lib/shared/health-factor-text";

const DAY_S = 86_400;
/** The least a day's debt is worth, in dollars, for its health to leave out
 *  collateral worth under a cent. */
const WITHOUT_DEBT_MIN = 1;
/** A level further than this factor from the day's price is not drawn. */
const LEVEL_REACH = 10;

/** The most factor reads one page asks for its health view. */
export const HEALTH_READS_MAX = 60;

/** The factors one read gives, at the end of its block. */
export interface FactorRead {
  /** The UTC day of the read's block. */
  day: number;
  block: number;
  /** Per asset, keyed as the timeline keys it: the factor its supply counts
   *  at as a fraction, 0 where it backs no debt. */
  lt: Record<string, number>;
  /** Per asset, the factor its debt counts at where it is not 1 (Dolomite's
   *  borrow premium, 1 + premium). */
  dw?: Record<string, number>;
  /** A ratio view's line at this read (`HealthSource.ratio`): the minimum
   *  ratio or the threshold, in the ratio's terms. */
  line?: number;
  /** A ratio view's second line at this read, short of `line` (f(x)'s
   *  rebalance ratio, `HealthSource.ratio.warn`). */
  warn?: number;
}

/** A read that did not answer: the day and block of what was asked. */
export interface MissedRead {
  day: number;
  block: number;
}

/** One asset's line on a day: its balances at the day's close, its price
 *  and its factor (0 where it does not count as collateral). */
export interface HealthLine {
  asset: string;
  coll: number;
  debt: number;
  price: number;
  lt: number;
  /** The factor the debt counts at, 1 where unset. */
  dw?: number;
}

/** The names a ratio's and its levels' formulas give their rows. */
export interface RatioInputs {
  price: string;
  /** Unset where the levels state a rule: their receipts list no rows. */
  line?: string;
  warn?: string;
  /** The formula's words for the two sides. Default "collateral" and "debt". */
  sides?: { collateral: string; debt: string };
  /** An asset's name in the rows, where its key is not one. */
  name?: (asset: string) => string;
  /** The factors the ratio weighs each asset by, as rows. */
  factors?: (lines: readonly HealthLine[], line: number) => ProvInput[];
}

/** What a family's health view names. */
export interface HealthSource {
  /** "the AaveOracle": read as "{oracle} price". */
  oracle: string;
  /** "the Pool": read as "{pool}'s thresholds". */
  pool: string;
  chain: number;
  /** What the factors are called, short and long. Default
   *  ["thresholds", "liquidation thresholds"]. */
  factors?: [string, string];
  /** One factor in the receipt's formula. Default "liquidation threshold". */
  factor?: string;
  /** Where the caption says the factors are read. Default "at each day's
   *  last event". */
  readAt?: string;
  /** Today's point in words. Default "{pool}'s figure for the position now,
   *  the card's". */
  live?: string;
  /** What a health factor under 1 lets happen. Default "{pool} lets a
   *  liquidator repay the debt". */
  below?: string;
  /** Where the receipt says the factors were held. Default "the {factors
   *  long} {pool} held after the event at block {block}". */
  held?: string;
  /** How a day's price is chosen: in the caption, and in a day's receipt.
   *  Default ["recorded each day", "recorded that day"]. */
  priceAt?: [string, string];
  /** The family's prices are its events' (Morpho, f(x)): a day with no
   *  event on it rests on the last event's price and is drawn dotted
   *  (`PriceSeries.heldDays`). */
  stepped?: true;
  /** Each asset's level on a day from its lines and health factor, where
   *  the family's card derives it otherwise than `basketLevels`; the rule
   *  in words, and the receipt's sentences where they are the family's. */
  levels?: {
    of?: (lines: readonly HealthLine[], hf: number) => Map<string, number>;
    /** Its formula, whose terms `ratio.inputs` names, or `rule`, a sentence. */
    formula?: string;
    rule?: string;
    summary?: string;
    /** The level's name on the chart's mark (PriceLevel.label). */
    label?: string;
    here?: { live: string; read: string };
  };
  /** The view in the card's terms where the card states a ratio against a
   *  line rather than a health factor (MakerDAO's collateral ratio against
   *  its minimum, Fluid's position ratio against its threshold): each day's
   *  ratio from the health factor and the read's `line`, a health factor of
   *  1 being the ratio on the line. */
  ratio?: {
    /** "Collateral ratio": the view's name in the list. */
    label: string;
    /** Which side of the line the position is liquidatable on:
     *  "below", ratio = health factor × line; "above", ratio = line ÷
     *  health factor. */
    liquidates: "below" | "above";
    formula: string;
    /** What the ratio's and the levels' formulas call the day's price and the
     *  line, for the receipts' rows. */
    inputs: RatioInputs;
    /** The line's rule and receipt: a rule in words, since the line is a
     *  threshold read as it is. `here`, the sentence on a day's line
     *  where the line steps. */
    line: { rule: string; summary: string; here?: { live: string; read: string } };
    /** The view's sentence in the charts' how-to-read. */
    help: string;
    /** Places in percent where the card prints other than one. */
    digits?: number;
    /** A second line short of the liquidation line, from each read's
     *  `warn` (f(x)'s rebalance ratio): its formula, receipt and verb, and
     *  each collateral's level there, the price at which the ratio meets
     *  it, every other balance held. Worked from the asset's liquidation
     *  level by the two lines' ratio, which holds where the ratio moves
     *  with one collateral's price alone. */
    warn?: {
      verb: string;
      rule: string;
      summary: string;
      note: ReceiptNote;
      level: { formula: string; summary: string; here: { live: string; read: string }; note: ReceiptNote };
    };
  };
}

export const BASKET_LEVEL_RULE =
  "the price at which the health factor reaches 1, every other balance and price held at the day's";

/** Ruling 7: each asset's price at which the health factor reaches 1, every
 *  other balance and price held; for a debt asset the debt price that
 *  reaches it. */
export function basketLevels(lines: readonly HealthLine[]): Map<string, number> {
  let w = 0;
  let debt = 0;
  for (const l of lines) {
    w += l.coll * l.price * l.lt;
    debt += l.debt * (l.dw ?? 1) * l.price;
  }
  const out = new Map<string, number>();
  for (const l of lines) {
    const cw = l.coll * l.lt;
    const dd = l.debt * (l.dw ?? 1);
    if (cw - dd !== 0) out.set(l.asset, (debt - dd * l.price - (w - cw * l.price)) / (cw - dd));
  }
  return out;
}

/** Today's levels from the card's read (its balances, prices and factors,
 *  keyed as the timeline keys its assets): ruling 7's level as a share of the
 *  read's price, at the timeline's price today, so a read quoted in another
 *  unit (a Comet's) lands on the chart's axis. */
export function cardLevels(
  lines: readonly HealthLine[],
  todayPrices: Record<string, number> | undefined,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [asset, level] of basketLevels(lines)) {
    const l = lines.find((x) => x.asset === asset)!;
    const p = todayPrices?.[asset];
    if (l.price > 0 && p != null && p > 0) out[asset] = (level / l.price) * p;
  }
  return out;
}

/** The events whose factors the health view reads: the last event of each
 *  of the most recent `max` days with events, ascending. */
export function healthReadPicks<E extends { blockNumber: number; timestamp: number }>(
  events: readonly E[],
  max: number,
): E[] {
  const byDay = new Map<number, E>();
  for (const e of events) {
    const d = Math.floor(e.timestamp / DAY_S);
    const had = byDay.get(d);
    if (!had || e.blockNumber > had.blockNumber || (e.blockNumber === had.blockNumber && e.timestamp >= had.timestamp))
      byDay.set(d, e);
  }
  return [...byDay.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(-max)
    .map(([, e]) => e);
}

/** The last observation on or before `day`, or null. */
function obsAt(obs: readonly DayObs[] | undefined, day: number): number | null {
  if (!obs || obs.length === 0) return null;
  let lo = 0;
  let hi = obs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (obs[mid][0] <= day) lo = mid + 1;
    else hi = mid;
  }
  const o = obs[lo - 1];
  return o && o[1] > 0 ? o[1] : null;
}

/** Collateral a day's figure leaves out: its symbol and its balance. */
interface LeftOut {
  symbol: string;
  amount: number;
}

const leftOutRows = (xs: readonly LeftOut[] = []): ProvInput[] =>
  xs.map((x) => ({
    label: `${x.symbol} left out`,
    value: smallAmountText(x.amount),
    kind: "derived",
    note: "no recent price, and worth under a cent at its last one",
  }));

/** A day's price as a receipt row prints it, in the timeline's unit. */
interface DayPrice {
  isOne: (v: number) => boolean;
  text: (v: number) => string;
}

/** The day's balances: the collaterals (or the one a level is of) and the debts,
 *  a debt not in the price's unit with its price. */
function balanceRows(lines: readonly HealthLine[], price: DayPrice, names?: RatioInputs, only?: string): ProvInput[] {
  const { collateral, debt } = names?.sides ?? { collateral: "collateral", debt: "debt" };
  const of = (asset: string, what: string) => `${names?.name?.(asset) ?? asset} ${what}`.trim();
  const row = (label: string, value: string): ProvInput => ({ label, value, kind: "derived" });
  return lines.flatMap((l) => [
    ...(l.coll > 0 && (only == null || l.asset === only)
      ? [{ ...row(of(l.asset, collateral), amountText(l.coll)), note: "held at the day's close" }]
      : []),
    ...(l.debt > 0 ? [{ ...row(of(l.asset, debt), amountText(l.debt)), note: "owed at the day's close" }] : []),
    ...(l.debt > 0 && only != null && !price.isOne(l.price) ? [row(of(l.asset, "price"), price.text(l.price))] : []),
  ]);
}

export const factorValue = (v: number) => numberText(v, { maximumFractionDigits: 6 });

/** What a day's health factor or ratio is worked from: the balances, the prices
 *  and, on a health factor, each asset's factor. */
function dayInputs(
  d: { lines: readonly HealthLine[]; line?: number; without?: readonly LeftOut[] } | undefined,
  price: DayPrice,
  names: RatioInputs | undefined,
  factor: string | null,
): ProvInput[] | null {
  if (!d) return null;
  return [
    ...balanceRows(d.lines, price, names),
    ...leftOutRows(d.without),
    ...d.lines
      .filter((l) => l.coll > 0 || !price.isOne(l.price))
      .map(
        (l): ProvInput => ({
          label: `${names?.name?.(l.asset) ?? l.asset} ${names?.price ?? "price"}`.trim(),
          value: price.text(l.price),
          kind: "chain",
          pclass: "oracle",
        }),
      ),
    ...(names?.factors && d.line != null ? names.factors(d.lines, d.line) : []),
    ...(factor
      ? d.lines
          .filter((l) => l.coll > 0)
          .map(
            (l): ProvInput => ({
              label: `${l.asset} ${factor}`,
              value: factorValue(l.lt),
              kind: "chain",
              pclass: "state",
            }),
          )
      : []),
  ];
}

/** The health view and each held asset's level, from the timeline's day rows
 *  and daily prices and the factor reads (ascending by block). Null where
 *  there is no read or no day with debt. `liveHf` is the card's health factor
 *  for an open position's today. */
export function healthView(
  t: FlowTimeline,
  reads: readonly FactorRead[],
  o: {
    liveHf?: number | null;
    /** The card's levels today, by asset, where the card states one per
     *  collateral: an open position's today draws these. */
    liveLevels?: Record<string, number> | null;
    /** A ratio view's line today, the card's (its minimum ratio or threshold). */
    liveLine?: number | null;
    source?: HealthSource;
    /** The reads that did not answer, ascending by block. */
    missed?: readonly MissedRead[];
  },
): { health: PriceSeries; marks: Record<string, PriceMarks> } | null {
  if (reads.length === 0 || t.days.length === 0 || !t.dailyPrices) return null;
  const src = o.source ?? { oracle: "the oracle", pool: "the protocol", chain: 1 };
  const [factors, factorsLong] = src.factors ?? ["thresholds", "liquidation thresholds"];
  const levelsOf = src.levels?.of ?? basketLevels;
  // A timeline in grains of a token unit (Fluid's) draws its price pane in
  // the unit: the levels are worked in grains and drawn in the unit.
  const unitDiv = 10 ** (t.unit?.scale ?? 0);
  const price: DayPrice = {
    isOne: (v) => v / unitDiv === 1,
    text: (v) =>
      t.unit
        ? `${numberText(shownPrice(v / unitDiv), { maximumSignificantDigits: 12 })} ${t.unit.symbol}`
        : priceText(v),
  };
  const days = t.days;
  const held = new Map<string, { side: FlowSide; asset: string; amount: number; index?: number; day: number }>();
  for (const d of days)
    for (const b of d.balances)
      held.set(`${b.side}:${b.asset}`, {
        side: b.side,
        asset: b.asset,
        amount: b.amount,
        ...(b.index != null ? { index: b.index } : {}),
        day: d.day,
      });
  const open = [...held.values()].some((h) => h.amount > 0);
  const first = days[0].day;
  const last = days[days.length - 1].day;
  const today = t.today ?? last;
  const end = open ? Math.max(last, today) : last;
  held.clear();
  const symbols = new Map(days.flatMap((d) => d.balances.map((b) => [b.asset, b.symbol] as const)));
  const inDollars = !t.unit && !t.sideUnits;
  // An asset's days with a price, for the last one it had.
  const pricedDays = new Map<string, readonly DayObs[]>();
  const lastPrice = (asset: string, day: number): number | undefined => {
    let obs = pricedDays.get(asset);
    if (!obs) pricedDays.set(asset, (obs = (t.dailyPrices?.[asset] ?? []).filter((x) => x[1] > 0)));
    return obsAt(obs, day) ?? undefined;
  };

  const ratio = src.ratio;
  const hfPoints: PricePoint[] = [];
  const linePoints: PricePoint[] = [];
  const warnPoints: PricePoint[] = [];
  const heldDays: number[] = [];
  const levels = new Map<string, PricePoint[]>();
  const warnLevels = new Map<string, PricePoint[]>();
  // What each day's point is worked from, for its receipt; none on the live
  // point, which is the card's figure.
  const atDay = new Map<number, { lines: HealthLine[]; line?: number; warn?: number; without?: LeftOut[] }>();
  // The assets that left a day in debt with no point for want of a price.
  const unpriced = new Map<number, { old: string[]; never: string[] }>();
  const push = (to: Map<string, PricePoint[]>, asset: string, p: PricePoint) => {
    const run = to.get(asset);
    if (run) run.push(p);
    else to.set(asset, [p]);
  };
  const missed = o.missed ?? [];
  let di = 0;
  let ri = 0;
  let mi = -1;
  for (let day = first; day <= end; day++) {
    let eventDay = false;
    while (di < days.length && days[di].day <= day) {
      const d = days[di++];
      if (d.day === day) eventDay = true;
      for (const b of d.balances)
        held.set(`${b.side}:${b.asset}`, {
          side: b.side,
          asset: b.asset,
          amount: b.amount,
          ...(b.index != null ? { index: b.index } : {}),
          day: d.day,
        });
    }
    while (ri + 1 < reads.length && reads[ri + 1].day <= day) ri++;
    while (mi + 1 < missed.length && missed[mi + 1].day <= day) mi++;
    const read = reads[ri];
    const live = open && day === today && o.liveHf != null && o.liveHf > 0;
    // The day's factors stand on a read that was missed.
    const unread =
      read.day <= day ? (missed[mi]?.block ?? 0) > read.block : (missed[0]?.block ?? Infinity) < read.block;
    if (unread && !live) continue;
    // Each asset's balance on each side at the day's close, and its price.
    const lines = new Map<string, { coll: number; debt: number; price: number }>();
    const without: { asset: string; amount: number }[] = [];
    const bare: string[] = [];
    let owing = false;
    for (const h of held.values()) {
      if (!(h.amount > 0)) continue;
      if (h.side === "debt") owing = true;
      const amount = grownBalance(t.indexes, h.asset, h.side, h.amount, h.day, h.index, day).amount;
      const price = (live ? t.todayPrices?.[h.asset] : undefined) ?? obsAt(t.dailyPrices[h.asset], day);
      if (price == null) {
        if (inDollars && h.side === "collateral") without.push({ asset: h.asset, amount });
        else bare.push(h.asset);
        continue;
      }
      const line = lines.get(h.asset) ?? { coll: 0, debt: 0, price };
      if (h.side === "collateral") line.coll += amount;
      else line.debt += amount;
      lines.set(h.asset, line);
    }
    if (without.length > 0) {
      const owed = [...lines.values()].reduce((sum, l) => sum + l.debt * l.price, 0);
      const small = smallWithout(without.map((x) => ({ amount: x.amount, last: lastPrice(x.asset, day) })));
      if (!small || owed < WITHOUT_DEBT_MIN) bare.push(...without.map((x) => x.asset));
    }
    if (bare.length > 0) {
      const names = (had: boolean) => [
        ...new Set(bare.filter((a) => (lastPrice(a, day) != null) === had).map((a) => symbols.get(a) ?? a)),
      ];
      if (owing) unpriced.set(day, { old: names(true), never: names(false) });
      continue;
    }
    let w = 0;
    let debt = 0;
    let known = true;
    const dayLines: HealthLine[] = [];
    for (const [asset, l] of lines) {
      const lt = l.coll > 0 ? read.lt[asset.toLowerCase()] : 0;
      const dw = l.debt > 0 ? (read.dw?.[asset.toLowerCase()] ?? 1) : 1;
      if (lt == null) {
        known = false;
        break;
      }
      w += l.coll * l.price * lt;
      debt += l.debt * dw * l.price;
      dayLines.push({ asset, ...l, lt, ...(dw !== 1 ? { dw } : {}) });
    }
    if (!known || !(debt > 0)) continue;
    const hf = live ? o.liveHf! : w / debt;
    // A ratio liquidatable above its line falls toward 0 as the health factor
    // grows, so it has no cap: its card prints a dust debt's 0.0%.
    if (!(hf > 0) || (hf >= HF_CAP && ratio?.liquidates !== "above")) continue;
    const block = live ? null : read.block;
    if (!live)
      atDay.set(day, {
        lines: dayLines,
        line: read.line,
        warn: read.warn,
        ...(without.length > 0
          ? { without: without.map((x) => ({ symbol: symbols.get(x.asset) ?? x.asset, amount: x.amount })) }
          : {}),
      });
    let warnShare: number | null = null;
    if (ratio) {
      const line = live ? (o.liveLine ?? (unread ? undefined : read.line)) : read.line;
      if (line == null || !(line > 0)) continue;
      hfPoints.push([day, ratio.liquidates === "below" ? hf * line : line / hf, block]);
      linePoints.push([day, line, block]);
      const warn = unread ? undefined : read.warn;
      if (ratio.warn && warn != null && warn > 0) {
        warnPoints.push([day, warn, block]);
        // The price at which the ratio meets the second line, as a share of
        // the liquidation level's.
        warnShare = ratio.liquidates === "below" ? warn / line : line / warn;
      }
    } else {
      hfPoints.push([day, hf, block]);
      linePoints.push([day, 1, null]);
    }
    if (src.stepped && !eventDay && !live) heldDays.push(day);
    const dayLevels =
      live && o.liveLevels
        ? new Map(dayLines.flatMap((l) => (o.liveLevels![l.asset] > 0 ? [[l.asset, o.liveLevels![l.asset]]] : [])))
        : unread
          ? new Map<string, number>()
          : levelsOf(dayLines, hf);
    for (const [asset, level] of dayLevels) {
      const price = lines.get(asset)!.price;
      if (!(level > price / LEVEL_REACH && level < price * LEVEL_REACH)) continue;
      push(levels, asset, [day, level / unitDiv, block]);
      if (warnShare != null && lines.get(asset)!.coll > 0)
        push(warnLevels, asset, [day, (level * warnShare) / unitDiv, block]);
    }
  }
  if (hfPoints.length === 0) return null;
  const endWord: "today" | "close" = open ? "today" : "close";
  const sparseBefore = reads[0].day > hfPoints[0][0] ? reads[0].day : undefined;
  const name = ratio?.label ?? "Health factor";
  const heldWords = src.held ?? `the ${factorsLong} ${src.pool} held after the event at block {block}`;
  const health: PriceSeries = {
    key: "health",
    asset: { symbol: name, chain: src.chain },
    unit: ratio ? "ratio" : "health",
    grain: "daily",
    noCarry: true,
    noneWhy: (day: number) => {
      const xs = unpriced.get(day);
      const say = (of: string[], what: string) =>
        of.length > 0 ? [`${listWords(of)} ${of.length > 1 ? "have" : "has"} no ${what}`] : [];
      return xs ? listWords([...say(xs.old, "recent price"), ...say(xs.never, "price")]) : null;
    },
    source: `${src.pool}'s ${factors} ${src.readAt ?? "at each day's last event"}, with ${src.oracle} price ${src.priceAt?.[0] ?? "recorded each day"}`,
    points: hfPoints,
    inputs: (day: number) =>
      dayInputs(atDay.get(day), price, ratio?.inputs, ratio ? null : (src.factor ?? "liquidation threshold")),
    ...(ratio ? { liquidates: ratio.liquidates, help: ratio.help } : {}),
    ...(ratio?.digits != null ? { digits: ratio.digits } : {}),
    here: {
      live: `${name}: ${src.live ?? `${src.pool}'s figure for the position now, the card's`}.`,
      read: `${name}: on {day}, the balances held at the day's close, each at ${src.oracle} price ${src.priceAt?.[1] ?? "recorded that day"}, against ${heldWords}.`,
      formula: ratio?.formula ?? `Σ collateral × price × ${src.factor ?? "liquidation threshold"} ÷ Σ debt × price`,
    },
    level: {
      points: linePoints,
      rule: ratio?.line.rule ?? "below 1 the position can be liquidated",
      summary:
        ratio?.line.summary ??
        `Liquidation line. Below a health factor of 1 ${src.below ?? `${src.pool} lets a liquidator repay the debt`}.`,
      here: ratio?.line.here ?? null,
      end: endWord,
    },
    ...(ratio?.warn && warnPoints.length
      ? {
          warn: {
            points: warnPoints,
            rule: ratio.warn.rule,
            summary: ratio.warn.summary,
            end: endWord,
            verb: ratio.warn.verb,
            note: ratio.warn.note,
          },
        }
      : {}),
    ...(heldDays.length ? { heldDays } : {}),
    ...(sparseBefore != null ? { sparseBefore } : {}),
  };
  const levelInputs = (asset: string, at: "line" | "warn"): Pick<PriceLevel, "inputs"> => {
    const names = ratio?.inputs;
    if (!names?.line) return {};
    return {
      inputs: (day) => {
        const d = atDay.get(day);
        const line = d?.[at];
        return d && line != null
          ? [
              ...balanceRows(d.lines, price, names, asset),
              ...leftOutRows(d.without),
              { label: names[at] ?? at, value: factorValue(line), kind: "chain", pclass: "state" },
            ]
          : null;
      },
    };
  };
  const marks: Record<string, PriceMarks> = {};
  for (const [asset, pts] of levels)
    marks[asset] = {
      level: {
        points: pts,
        ...(src.levels?.formula
          ? { formula: src.levels.formula, ...levelInputs(asset, "line") }
          : { rule: src.levels?.rule ?? BASKET_LEVEL_RULE }),
        ...(src.levels?.label ? { label: src.levels.label } : {}),
        summary:
          src.levels?.summary ??
          `Liquidation level. The asset's price at which the health factor reaches 1, with every other balance and price as they stood on the day and the ${factors} ${src.pool} held at the day's last event.`,
        end: endWord,
        here: src.levels?.here ?? {
          live: "Here at today's balances and prices and the card's health factor.",
          read: `Here at the balances and prices of {day}, against the ${factors} ${src.pool} held after the event at block {block}.`,
        },
      },
      ...(ratio?.warn && warnLevels.get(asset)?.length
        ? {
            warn: {
              points: warnLevels.get(asset)!,
              ...ratio.warn.level,
              ...levelInputs(asset, "warn"),
              end: endWord,
              verb: ratio.warn.verb,
            },
          }
        : {}),
    };
  return { health, marks };
}
