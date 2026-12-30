// A side's sum in the Lifetime flows panel (components/shared/
// lifetime-flows-tip.tsx; rails-ops reference/lifetime-flows-scrubber.md):
// one signed line per component, in whole dollars, landing on what the side
// holds or owes at the cursor's date: the first line unsigned, each later line
// signed, the total under a rule.
//
// Order: what was held when the bars' window opens (where it opens after the
// first event), each inflow, each outflow in the bar's order, then the
// balancing item. The balancing item is the remainder: it is worked out from
// the printed figures (the total less every other printed line), so the
// printed lines add to the printed total, to the dollar. Its raw figure
// differs from the printed one by at most the rounding of the other lines.
//
// Pure, tested offline (scripts/verify/verify-lifetime-flows-state.ts).

import { NEAR_DAYS } from "@/lib/shared/near-price";
import { formatCompact } from "@/lib/shared/format-compact";
import { amountText, centsOf, faceAmount, roundAway, shownUsd } from "@/lib/shared/shown-usd";
import {
  differentBases,
  outsShort,
  spokenUsd,
  type FlowLeg,
  type FlowSegment,
  type FlowSide,
  type FlowSideState,
  type FlowUnit,
  type MarketMove,
} from "@/lib/shared/flows-timeline";
import { NOT_READ } from "@/lib/shared/overview-markdown";
import { formatUsdValue, numberText } from "@/lib/utils/format";

export type SumSign = "" | "+" | "−";

export interface SumLine {
  key: string;
  label: string;
  kind: "opening" | "in" | "out" | "rest";
  /** The segment the line states (a source, an outflow, the balancing item). */
  seg: FlowSegment;
  /** Signed whole dollars, as printed. */
  dollars: number;
  sign: SumSign;
  /** The printed figure, unsigned: "$79,412"; "—" where it has none. */
  amount: string;
  /** A line of legs with their parts: signed, the sum of their cents. */
  cents?: number;
  /** The events with no price the line's dollars leave out (`leftOutWords`). */
  leftOut?: string;
  /** The assets of an unpriced leg: the line draws no figure. */
  unpriced?: string[];
  /** The balancing item has no figure, and why. */
  none?: string;
}

export interface SideSumRows {
  lines: SumLine[];
  /** What is held or owed, in whole dollars, and printed; `cents` where the
   *  lines are in cents. */
  total: { dollars: number; amount: string; seg: FlowSegment; cents?: number; none?: string };
}

/** The figure a line draws where it has none. */
export const NO_FIGURE = "—";
export { NOT_READ };

/** A line's figure, "at least" where what moved since the last event was not read. */
export const lineText = (seg: Pick<FlowSegment, "atLeast">, text: string): string =>
  seg.atLeast ? `at least ${text}` : text;

/** Why a side whose lines leave events out has no market move. */
export const LEFT_OUT_REST = "No dollar figure: the lines above leave out events with no price.";

/** Why a turnover worked out from such a sum is not stated. */
export const TURNOVER_LEFT_OUT = "How many times it turned over is not stated: a deposit with no price is left out.";

/** Why it is not where no day with an event has a price for all the collateral. */
export const highUnknown = (assets: readonly string[]): string =>
  `How many times it turned over is not stated: ${listWords([...assets])} ${assets.length > 1 ? "have" : "has"} no price within ${NEAR_DAYS} days of any day with an event.`;

/** The events a sum leaves out for want of a price, by asset. */
export type LeftOut = { symbol: string; events: number }[];

/** "2 WBTC events and 1 ETH event with no price left out": the note beside a
 *  sum that leaves events out; "" where it leaves out none. */
export function leftOutWords(of: LeftOut): string {
  const by = new Map<string, number>();
  for (const { symbol, events } of of) if (events > 0) by.set(symbol, (by.get(symbol) ?? 0) + events);
  if (by.size === 0) return "";
  const each = [...by].map(([s, n]) => `${n.toLocaleString("en-US")} ${s} event${n === 1 ? "" : "s"}`);
  return `${listWords(each)} with no price left out`;
}

export const leftOutOf = (legs: readonly FlowLeg[]): LeftOut =>
  legs.flatMap((l) => (l.leftOut ? [{ symbol: l.symbol ?? "", events: l.leftOut }] : []));

const toCents = centsOf;

/** The events with no price a line's dollars leave out: its legs', or a served line's. */
export const segLeftOut = (seg: Pick<FlowSegment, "legs" | "leftOutBy">): LeftOut =>
  seg.leftOutBy ?? leftOutOf(seg.legs ?? []);

/** A line's note of what its dollars leave out; none where they leave out none. */
const leftOutOn = (seg: FlowSegment): Pick<SumLine, "leftOut"> => {
  const leftOut = seg.leftOut ? leftOutWords(segLeftOut(seg)) : "";
  return leftOut ? { leftOut } : {};
};

/** "$79,412": whole dollars with thousands separators, unsigned. */
export function wholeUsd(v: number, unit?: FlowUnit): string {
  // A figure with no price (not a number) prints no figure (ui-jobs 743).
  if (!Number.isFinite(v)) return NO_FIGURE;
  if (unit) {
    const x = Math.round(Math.abs(v)) / 10 ** unit.scale;
    const d = unit.scale;
    return `${numberText(x, { minimumFractionDigits: d, maximumFractionDigits: d })} ${unit.symbol}`;
  }
  // An amount that would round to $0 keeps its cents: "$0.03", "< $0.01".
  const a = Math.abs(v);
  return a > 0 && a < 0.5 ? formatUsdValue(a) : `$${numberText(Math.round(a))}`;
}

/** Signed; no "−" on a figure that prints as zero, nor before "< $0.01". */
export const signedUsd = (dollars: number, unit?: FlowUnit): string => {
  const face = wholeUsd(dollars, unit);
  return `${dollars < 0 && !face.startsWith("<") && /[1-9]/.test(face) ? "−" : ""}${face}`;
};

/** The side's sum at a stop, as the panel prints it. */
export function sideSumRows(st: FlowSideState, unit?: FlowUnit): SideSumRows {
  const held = st.bar.find((s) => s.fill === "held") as FlowSegment;
  // A held asset with no price that day: no held figure, and no remainder
  // worked out from one (ui-jobs 743).
  if (unit && [...st.sources, ...st.bar].some((x) => x.unpriced?.length || x.leftOut))
    return unitGapRows(st, held, unit);
  if (!unit && held.unpriced?.length) return heldUnpricedRows(st, held);
  // A side whose lines carry their legs (ui-jobs 743) sums in cents, and one a
  // served line of which leaves an event out, or has no figure.
  if (!unit && [...st.sources, ...st.bar].some((x) => x.legs || x.leftOutBy || x.unpriced?.length))
    return centsSumRows(st, held);
  const totalDollars = roundAway(heldCents(held, unit) ?? st.now);
  const raw: Omit<SumLine, "sign" | "amount">[] = [];
  for (const seg of st.sources) {
    if (seg.fill !== "in") continue;
    raw.push({
      key: seg.key,
      label: seg.label,
      kind: seg.key.endsWith("-opening") ? "opening" : "in",
      seg,
      dollars: Math.round(seg.value),
    });
  }
  for (const seg of st.bar) {
    if (seg.fill !== "out") continue;
    raw.push({ key: seg.key, label: seg.label, kind: "out", seg, dollars: -Math.round(seg.value) });
  }
  const rest = st.sources.find((s) => s.fill === "estimate");
  // A balancing item under half a dollar holds nothing but the other lines'
  // rounding: the lines are rounded together instead (largest remainder), so
  // no line states a dollar the position never had.
  if (rest && Math.abs(rest.value) < 0.5 && raw.length > 0) {
    const signed = raw.map((l) => (l.kind === "out" ? -l.seg.value : l.seg.value));
    const parts = apportionSigned(signed, totalDollars);
    raw.forEach((l, i) => (l.dollars = parts[i]));
  }
  const shown = raw.filter((l) => l.dollars !== 0);
  if (rest) {
    const dollars = totalDollars - shown.reduce((a, l) => a + l.dollars, 0);
    if (dollars !== 0) shown.push({ key: rest.key, label: rest.label, kind: "rest", seg: rest, dollars });
  }
  const lines: SumLine[] = shown.map((l, i) => ({
    ...l,
    sign: (i === 0 && l.dollars > 0 ? "" : l.dollars < 0 ? "−" : "+") as SumSign,
    amount: lineText(l.seg, wholeUsd(l.dollars, unit)),
  }));
  // A line with nothing recorded, whose part since the last event was not read: before the balancing item.
  const unread = raw.filter((l) => l.kind === "in" && l.seg.atLeast && l.dollars === 0);
  const restAt = lines.findIndex((l) => l.kind === "rest");
  lines.splice(
    restAt < 0 ? lines.length : restAt,
    0,
    ...unread.map((l) => ({ ...l, sign: "" as const, amount: NOT_READ })),
  );
  const total = lineText(held, wholeUsd(totalDollars || st.now, unit));
  return { lines, total: { dollars: totalDollars, amount: total, seg: held } };
}

const printsCents = (v: number): boolean => Math.abs(v) >= 0.005 && Math.abs(v) < 0.5;

/** Whether a market move of `cents` has a row beside `lines` and their
 *  `total`: always from half a dollar up. A smaller one is left out where every
 *  figure prints in whole dollars and those add to the printed total within
 *  $1, on a side of $10 or more, or closed; else it has its row from a cent,
 *  so a reader adding the rows up is not left short (ui-jobs 1215). */
export function marketDrawn(cents: number, lines: readonly number[], total: number, unit?: FlowUnit): boolean {
  if (roundAway(cents) !== 0) return true;
  if (unit || Math.abs(cents) < 0.005) return false;
  if ((total > 0 && total < 10) || [...lines, total].some(printsCents)) return true;
  return Math.abs(lines.reduce((a, v) => a + roundAway(v), 0) - roundAway(total)) > 1;
}

/** The side's sum in cents (ui-jobs 743): each line the sum of its legs'
 *  cents, printed to the dollar; a line holding an unpriced leg draws no
 *  figure; the balancing item is what is held or owed, to the cent, less
 *  the lines, and has no figure where a line has none or the lines and the
 *  held figure stand on different bases. Nothing is apportioned: the cents
 *  add, and each face is its cents to the dollar. */
function centsSumRows(st: FlowSideState, held: FlowSegment): SideSumRows {
  const total = heldCents(held) ?? toCents(Math.max(0, st.now));
  const raw: SumLine[] = [];
  const push = (seg: FlowSegment, kind: SumLine["kind"], sign: 1 | -1) => {
    if (seg.unpriced?.length) {
      raw.push({
        key: seg.key,
        label: seg.label,
        kind,
        seg,
        dollars: 0,
        sign: "",
        amount: NO_FIGURE,
        unpriced: seg.unpriced,
      });
      return;
    }
    const cents = sign * toCents(seg.value);
    if (Math.abs(cents) < 0.005) return;
    raw.push({
      key: seg.key,
      label: seg.label,
      kind,
      seg,
      dollars: roundAway(cents),
      sign: "",
      amount: "",
      cents,
      ...leftOutOn(seg),
    });
  };
  for (const seg of st.sources) if (seg.fill === "in") push(seg, seg.key.endsWith("-opening") ? "opening" : "in", 1);
  for (const seg of st.bar) if (seg.fill === "out") push(seg, "out", -1);
  const rest = st.sources.find((x) => x.fill === "estimate");
  if (rest) {
    const unpriced = [...new Set(raw.flatMap((l) => l.unpriced ?? []))];
    // A leg with no basis of its own stands on the family's.
    const heldBasis = held.priceBasis ?? "";
    const bases = [...new Set(raw.flatMap((l) => (l.seg.legs ?? []).map((g) => g.basis ?? heldBasis)))];
    const unseen = raw.find((l) => l.seg.unseen)?.seg.unseen;
    const market: MarketMove = unpriced.length
      ? { none: unseen ?? `No dollar figure: ${noPriceWords(unpriced)}.` }
      : raw.some((l) => l.seg.leftOut)
        ? { none: LEFT_OUT_REST }
        : bases.some((b) => b !== heldBasis)
          ? {
              none: differentBases(
                bases.filter((b) => b !== heldBasis).join(" and ") || "another basis",
                heldBasis || "another basis",
              ),
            }
          : (() => {
              const lines = toCents(raw.reduce((a, l) => a + (l.cents ?? 0), 0));
              return { cents: toCents(total - lines), held: total, lines };
            })();
    const seg = { ...rest, market };
    if ("none" in market)
      raw.push({
        key: rest.key,
        label: rest.label,
        kind: "rest",
        seg,
        dollars: 0,
        sign: "",
        amount: NO_FIGURE,
        none: market.none,
      });
    else if (
      rest.label.startsWith("Market move")
        ? marketDrawn(
            market.cents,
            raw.map((l) => l.cents ?? 0),
            total,
          )
        : Math.abs(market.cents) >= 0.005
    )
      raw.push({
        key: rest.key,
        label: rest.label,
        kind: "rest",
        seg,
        dollars: roundAway(market.cents),
        sign: "",
        amount: "",
        cents: market.cents,
      });
  }
  const lines = raw.map((l, i) => ({
    ...l,
    sign: (l.cents == null ? "" : i === 0 && l.cents > 0 ? "" : l.cents < 0 ? "−" : "+") as SumSign,
    amount: l.cents == null ? NO_FIGURE : wholeUsd(l.cents),
  }));
  return { lines, total: { dollars: roundAway(total), amount: wholeUsd(total), seg: held, cents: total } };
}

/** An amount left out of a figure, "under 0.000001" below six decimals. */
export const smallAmountText = (amount: number): string => {
  const n = amountText(amount);
  return n === "0" ? "under 0.000001" : n;
};

/** "without 0.000001 USDG, no recent price": the collateral a figure stands
 *  without (`smallWithout`, near-price.ts). */
export const withoutWords = (xs: readonly { symbol: string; amount: number }[]): string =>
  `without ${listWords(xs.map((x) => `${smallAmountText(x.amount)} ${x.symbol}`))}, no recent price`;

/** "WETH has no price at this block"; "WETH and USDC have no price at this
 *  block". Callers open it with "No dollar figure: ". */
export const noPriceWords = (xs: string[]): string =>
  `${listWords(xs)} ${xs.length > 1 ? "have" : "has"} no price at this block`;

/** Why a held figure has none: the balances not read today, which a day since
 *  the last event is measured to, then the assets with no price. Callers open
 *  it with "No dollar figure: ". */
export function noHeldWords(unpriced: readonly string[], unread: readonly string[] = []): string {
  const rest = unpriced.filter((s) => !unread.includes(s));
  return [
    ...(unread.length
      ? [`today's ${listWords([...unread])} ${unread.length > 1 ? "balances were" : "balance was"} not read`]
      : []),
    ...(rest.length ? [noPriceWords(rest)] : []),
  ].join(", and ");
}

/** Why a held figure has none, as a sentence. */
export const whyNoHeld = (held: Pick<FlowSegment, "unpriced" | "unread" | "unseen">): string =>
  held.unseen ?? `No dollar figure: ${noHeldWords(held.unpriced ?? [], held.unread)}.`;

/** A side whose held figure has no price that day: the flows as they stand,
 *  the total "—" naming the asset, and no balancing item. */
function heldUnpricedRows(st: FlowSideState, held: FlowSegment): SideSumRows {
  const none = whyNoHeld(held);
  const raw: SumLine[] = [];
  for (const seg of st.sources)
    if (seg.fill === "in" && (seg.value || seg.leftOutBy))
      raw.push({
        key: seg.key,
        label: seg.label,
        kind: seg.key.endsWith("-opening") ? "opening" : "in",
        seg,
        dollars: roundAway(toCents(seg.value)),
        sign: "",
        amount: "",
        ...leftOutOn(seg),
      });
  for (const seg of st.bar)
    if (seg.fill === "out" && (seg.value || seg.leftOutBy))
      raw.push({
        key: seg.key,
        label: seg.label,
        kind: "out",
        seg,
        dollars: -roundAway(toCents(seg.value)),
        sign: "",
        amount: "",
        ...leftOutOn(seg),
      });
  const lines = raw.map((l, i) => ({
    ...l,
    sign: (i === 0 && l.dollars > 0 ? "" : l.dollars < 0 ? "−" : "+") as SumSign,
    amount: seg_amount(l),
  }));
  return { lines, total: { dollars: 0, amount: NO_FIGURE, seg: held, none } };
}
/** The same in a token's units, where the held figure or a line has no price, or
 *  a line leaves events out: the figures that stand, "—" on each that does not,
 *  and on the rest. */
function unitGapRows(st: FlowSideState, held: FlowSegment, unit: FlowUnit): SideSumRows {
  const segs = [...st.sources.filter((x) => x.fill === "in"), ...st.bar.filter((x) => x.fill === "out")];
  const gaps = [...new Set([held, ...segs].flatMap((x) => x.unpriced ?? []))];
  const none =
    held.unseen ??
    (gaps.length > 0
      ? noUnitFigure(gaps, unit, held.notRead && !segs.some((x) => x.unpriced?.length))
      : `No ${unit.symbol} figure: the lines above leave out events with no price.`);
  const lines: SumLine[] = [];
  for (const seg of segs) {
    const kind = seg.fill === "out" ? "out" : seg.key.endsWith("-opening") ? "opening" : "in";
    const dollars = (kind === "out" ? -1 : 1) * Math.round(seg.value);
    const line = { key: seg.key, label: seg.label, kind, seg } as const;
    if (seg.unpriced?.length) lines.push({ ...line, dollars: 0, sign: "", amount: NO_FIGURE, unpriced: seg.unpriced });
    else if (dollars !== 0)
      lines.push({
        ...line,
        dollars,
        sign: lines.length === 0 && dollars > 0 ? "" : dollars < 0 ? "−" : "+",
        amount: lineText(seg, wholeUsd(dollars, unit)),
        ...leftOutOn(seg),
      });
    else if (seg.atLeast && kind === "in") lines.push({ ...line, dollars: 0, sign: "", amount: NOT_READ });
  }
  const rest = st.sources.find((x) => x.fill === "estimate");
  if (rest) {
    const seg = { ...rest, market: { none } };
    lines.push({ key: rest.key, label: rest.label, kind: "rest", seg, dollars: 0, sign: "", amount: NO_FIGURE, none });
  }
  const gone = held.unpriced?.length;
  const total = gone ? 0 : Math.round(st.now);
  return {
    lines,
    total: {
      dollars: total,
      amount: gone ? NO_FIGURE : wholeUsd(total, unit),
      seg: held,
      ...(gone ? { none: held.unseen ?? noUnitFigure(held.unpriced!, unit, held.notRead) } : {}),
    },
  };
}

/** What a side holds where its token's units have no figure for it: "138.1K
 *  sUSDe held, no price" with " within 7 days" after it on a past day, "price
 *  not read" today; null where it has a figure. A phone draws `short` alone. */
export function heldAloneWords(held: FlowSegment | undefined): { short: string; rest: string } | null {
  const alone = (held?.unitRows ?? []).filter((r) => r.unpriced && (r.amount ?? 0) > 0);
  if (alone.length === 0) return null;
  const what = `${listWords(alone.map((r) => `${formatCompact(r.amount!)} ${r.symbol}`))} held`;
  return held!.notRead
    ? { short: `${what}, price not read`, rest: "" }
    : { short: `${what}, no price`, rest: ` within ${NEAR_DAYS} days` };
}

/** Why a figure in a token's units is "—"; `notRead`, today's. */
export const noUnitFigure = (xs: readonly string[], unit: FlowUnit, notRead = false): string =>
  notRead
    ? `No ${unit.symbol} figure: ${listWords(xs.map((x) => `${x}'s`))} current ${xs.length > 1 ? "prices were" : "price was"} not read.`
    : `No ${unit.symbol} figure: ${listWords([...xs])} ${xs.length > 1 ? "have" : "has"} no price within ${NEAR_DAYS} days.`;

const seg_amount = (l: SumLine) => (l.seg.unpriced?.length ? NO_FIGURE : wholeUsd(l.dollars));

/** A past day's held figure from its rows: each asset's balance times that
 *  day's price, as shown, summed to the cent (ui-jobs 743); null where the
 *  segment carries no priced rows or the figures are a token's. */
export function heldCents(held: FlowSegment, unit?: FlowUnit): number | null {
  const rows = held.heldRows;
  if (unit || !rows?.length || rows.some((r) => (r.amount ?? 0) > 0 && r.priced?.price == null)) return null;
  return toCents(
    rows.reduce(
      (a, r) =>
        a +
        ((r.amount ?? 0) > 0
          ? r.priced!.face
            ? shownUsd(faceAmount(r.amount as number, r.priced!.price!), 1)
            : shownUsd(r.amount as number, r.priced!.price!)
          : 0),
      0,
    ),
  );
}

/** What is held or owed, spoken after its name; where it has no figure, why. */
export function spokenHeld(st: FlowSideState, word: string, unit?: FlowUnit): string {
  const held = st.bar[0];
  if (!held?.unpriced?.length)
    return `${word}: ${held ? lineText(held, spokenUsd(st.now, unit)) : spokenUsd(st.now, unit)}`;
  if (held.unseen) return `${word} has no figure. ${held.unseen.slice(0, -1)}`;
  const why = unit ? noUnitFigure(held.unpriced, unit, held.notRead) : whyNoHeld(held);
  return `${word} has ${why[0].toLowerCase()}${why.slice(1, -1)}`;
}

/** A bar's label: what is held or owed, of what came in, what left, and every
 *  segment it draws, so the bar reads without the Key. A total of an amount
 *  that has no figure is not spoken. */
export function spokenSide(
  st: FlowSideState,
  side: FlowSide,
  word: string,
  heldWord = "Still supplied",
  unit?: FlowUnit,
): string {
  const usd = (v: number) => spokenUsd(v, unit);
  const outs = st.bar.filter((s) => s.fill === "out");
  const liquidated = outs.filter((s) => s.tone === "liquidation").reduce((a, s) => a + s.value, 0);
  const [gone, short] = [(st.bar[0]?.unpriced?.length ?? 0) > 0, outsShort(st)];
  const left =
    side === "collateral"
      ? `${usd(st.out)} has left`
      : `${usd(st.out - liquidated)} repaid${liquidated > 0 ? `, ${usd(liquidated)} liquidated` : ""}`;
  const now = `${spokenHeld(st, word, unit)}${gone ? "" : side === "collateral" ? ` ${heldWord.toLowerCase()}` : " owed"}`;
  const cut = st.sources.find((s) => s.fill === "in" && s.atLeast);
  const came = cut ? lineText(cut, usd(st.total)) : usd(st.total);
  const of = gone || short ? "" : `, of ${came} ${side === "collateral" ? "that came in" : "owed in all"}`;
  const named = st.bar
    .filter((s) => s.width > 0)
    .map((s) => {
      const note = st.near ? leftOutOn(s).leftOut : undefined;
      return `${s.label} ${lineText(s, usd(s.value))}${note ? ` (${note})` : ""}`;
    });
  return `${now}${of}${short ? "" : `; ${left}`}.${named.length > 0 ? ` Segments: ${named.join(", ")}.` : ""}`;
}

/** "WETH", "WETH and USDC", "WETH, USDC and DAI". */
export const listWords = (xs: readonly string[]): string =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** The line under a side's sum that says how it is valued and what its
 *  balancing item holds: a family's own words where the balancing item
 *  carries them (Liquity), else the lending families' ("so it holds price
 *  changes and interest together"). `held` is "held" or "owed"; `at` the
 *  date in words ("at 5 Jul '25"). */
export function sumBasis(st: FlowSideState, rest: string, held: string, at: string): string {
  const seg = st.sources.find((x) => x.fill === "estimate");
  const tail = seg?.note
    ? `, so it is ${seg.note}.`
    : rest.toLowerCase() === "interest earned"
      ? "."
      : ", so it holds price changes and interest together.";
  return `${seg?.basis ?? "Each flow is valued at the price on its own day."} ${rest} is the remainder, ${held} ${at} less the lines above it${tail}`;
}

/** Signed whole parts that add to `total`: each part rounded, then the
 *  difference moved a unit at a time onto the parts whose rounding moved
 *  them furthest the other way. Parts that do not add to within a unit of
 *  the total are left rounded on their own. */
export function apportionSigned(parts: number[], total: number): number[] {
  const out = parts.map((v) => Math.round(v));
  const sum = parts.reduce((a, v) => a + v, 0);
  if (Math.abs(sum - total) >= 1) return out;
  let diff = total - out.reduce((a, v) => a + v, 0);
  const order = parts.map((v, i) => [v - out[i], i] as const);
  while (diff !== 0) {
    const up = diff > 0;
    order.sort((a, b) => (up ? b[0] - a[0] : a[0] - b[0]));
    const [, i] = order[0];
    out[i] += up ? 1 : -1;
    order[0] = [parts[i] - out[i], i];
    diff += up ? -1 : 1;
  }
  return out;
}

/** Whole-dollar parts that add to `total` (largest remainder), where the raw
 *  parts add to within a dollar of it; else each part rounded on its own. */
export function apportionDollars(parts: number[], total: number): number[] {
  const sum = parts.reduce((a, v) => a + v, 0);
  const floors = parts.map((v) => Math.floor(v));
  if (Math.abs(sum - total) >= 1 || parts.some((v) => v < 0)) return parts.map((v) => Math.round(v));
  let left = total - floors.reduce((a, v) => a + v, 0);
  const order = parts.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  const out = [...floors];
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i] += 1;
    left -= 1;
  }
  return out;
}
