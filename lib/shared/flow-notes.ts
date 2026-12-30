// What a figure of the Lifetime flows chart is, in words that hold no values
// (rails-ops ui-jobs 1242), for every protocol: the sentences are here once and
// a family gives its nouns (`FlowWords.nouns`). A line that only one family
// draws has its sentence in that family's file (`PriceSeries.note`,
// `PriceBand.note`, a level's `note`). The figures of an event card are in
// lib/shared/event-notes.ts.

import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import type { FlowModel, FlowSegment, FlowSide } from "@/lib/shared/flows-timeline";
import type { PriceSeries } from "@/lib/shared/price-series";

export interface FlowNouns {
  /** What the protocol calls a position: "Trove", "vault", "wallet". */
  position: string;
  /** What the first side is, after "the": "collateral", "claim". */
  first: string;
  /** What the second side is: "debt". */
  second?: string;
}

const LENDING: FlowNouns = { position: "position", first: "collateral", second: "debt" };
/** The first side's noun where a family gives none, from the chart's name for the side. */
const FIRST_OF: Record<string, string> = {
  Supplied: "supply",
  Deposited: "deposit",
  "Collateral and supply": "collateral and supply",
};
const firstOf = (label: string) => FIRST_OF[label] ?? LENDING.first;
const nounsOf = (m: FlowModel): FlowNouns => ({
  ...LENDING,
  first: firstOf(m.labels.collateral),
  ...m.words.nouns,
});

/** When a figure stands: the five ways a sentence can end its first clause. */
export const FLOW_THEN = {
  day: "at the end of this day",
  now: "now",
  event: "once this event was done",
  lastEvent: "as of the last event",
  estimated: "today, estimated from the last event",
} as const;
export type FlowThen = keyof typeof FLOW_THEN;

/** What each amount is counted at. */
export const FLOW_PRICED = {
  recorded: "each token at the price recorded for it",
  face: "each token counted as one dollar",
  unit: "counted in the chart's token",
  /** The side holds that token alone. */
  alone: "",
} as const;
export type FlowPriced = keyof typeof FLOW_PRICED;

const says = (sentence: string): ReceiptNote => ({ says: sentence });

/** The sentences on one side, in any nouns: for the test, which reads them in a made-up family's. */
export const flowSentences = (position: string, side: string, priced: FlowPriced) => {
  const at = FLOW_PRICED[priced] && `, ${FLOW_PRICED[priced]}`;
  return {
    line: says(`Every amount of this kind up to this point, added together${at}.`),
    built: says(`What built up between the ${position}'s events, added together up to this point.`),
    total: (then: FlowThen) => says(`The ${position}'s ${side} ${FLOW_THEN[then]}${at}.`),
    remainder: (then: FlowThen) =>
      says(`The difference between the ${side} ${FLOW_THEN[then]} and what the lines above add up to.`),
    priceMove: says(`How much the change in prices has added to the ${side}, or taken off it. No token moved.`),
    opening: says(`The ${position}'s ${side} at the end of the day before the first bar.`),
    // The day's card.
    day: says(`The ${side} at the end of this day: what the last event left, with anything that built up since.`),
    dayKept: says(`The ${side} the last event left. Nothing had changed by the end of this day.`),
    last: says(`The ${side} the last event left.`),
    lastUsd: says(`The ${side} the last event left, counted at this day's price.`),
    peak: says(`The ${side} at the end of the day with the highest figure${at}.`),
  };
};

/** The sentences that name no side. */
export const FLOW_NOTES = {
  tooSmall: says(
    "This token has no recent price and was worth under a cent at its last one, so the total leaves it out.",
  ),
  noFigure: says("There is no figure here: a price or an amount it needs is missing. The reason is below."),
  grew: says("How much the balance changed between the last event and the end of this day."),
  grewUsd: says(
    "How much the balance changed between the last event and the end of this day. It is counted at this day's price.",
  ),
  cameIn: says(
    "Everything that came in over the time these bars cover, added together. What later went out is still counted.",
  ),
  price: says("What one of this token was worth on this day."),
  priceNear: says("No price was recorded for this day, so this is the nearest one that was."),
  priceLast: says("No price was recorded for this day, so this is the last one before it."),
  share: says("What one share was worth on this day."),
} as const;

/** The sentences on how near the position is to liquidation. */
export const riskSentences = ({ position, first, second }: FlowNouns) => ({
  health: says(
    second
      ? `How the ${first} compared with the ${second} on this day, by the protocol's rule for liquidation.`
      : `How the ${position} stood on this day, by the protocol's rule for liquidation.`,
  ),
  line: says(`The figure at which the ${position} could be liquidated, by the protocol's rule.`),
  level: says(
    `The price of this token at which the ${position} could be liquidated on this day, with everything else unchanged.`,
  ),
});

/** `note`, of one token's part of the figure it is about. */
export const oneToken = (note: ReceiptNote): ReceiptNote => says(`${note.says} Only this token is counted here.`);

/** `note`, of a figure that leaves out what moved since the last event, which was not read. */
export const leastNote = (note: ReceiptNote): ReceiptNote => ({
  ...note,
  says: `${note.says} What moved since the last event was not read, so it is the least it can be.`,
});

/** A receipt opening on `note`, unless it has words already. Its rows stay
 *  unbuilt until it opens (`lazyProv`). */
export function withNote(p: Provenance, note: ReceiptNote | null | undefined): Provenance {
  if (!note || p.words) return p;
  return Object.defineProperties(
    {},
    { ...Object.getOwnPropertyDescriptors(p), words: { value: note, enumerable: true } },
  ) as Provenance;
}

/** A side's highest day where the page holds no model: the server found it. */
export const peakNote = (m: FlowModel | null, side: FlowSide, label: string): ReceiptNote =>
  m
    ? flowNotes(m).of(side).peak
    : flowSentences(LENDING.position, side === "debt" ? "debt" : firstOf(label), "recorded").peak;

/** A model's sentences. */
export function flowNotes(m: FlowModel) {
  const nouns = nounsOf(m);
  const pricedOf = (side: FlowSide): FlowPriced =>
    m.alone?.[side]
      ? "alone"
      : (m.sideUnits?.[side] ?? m.unit)
        ? "unit"
        : m.words.moment?.face?.includes(side)
          ? "face"
          : "recorded";
  const of = (side: FlowSide) =>
    flowSentences(nouns.position, side === "collateral" ? nouns.first : (nouns.second ?? nouns.first), pricedOf(side));
  const built = new Set(m.buckets.filter((b) => b.flow === "interest" || b.builds).map((b) => b.key));
  /** `when` as the receipts have it (`LastPointWords.when`). */
  const then = (when: string, isLive: boolean): FlowThen =>
    when.startsWith("the last event on")
      ? "lastEvent"
      : !isLive || when !== "now"
        ? "day"
        : m.lastRests === "estimated"
          ? "estimated"
          : "now";
  const segment = (s: FlowSegment, side: FlowSide, when: string, isLive: boolean): ReceiptNote => {
    const n = of(side);
    if (s.unseen || s.unpriced?.length || (s.market && "none" in s.market)) return FLOW_NOTES.noFigure;
    if (s.fill === "held") {
      const total = n.total(then(when, isLive));
      return s.atLeast ? leastNote(total) : total;
    }
    if (s.fill === "estimate")
      return s.key.endsWith("-interest") ? n.built : s.market ? n.priceMove : n.remainder(then(when, isLive));
    if (s.key.endsWith("-opening")) return n.opening;
    const line = built.has(s.key) ? n.built : n.line;
    return s.atLeast ? leastNote(line) : line;
  };
  return {
    of,
    segment,
    /** One token's part of a segment. */
    token(s: FlowSegment, symbol: string, side: FlowSide, when: string, isLive: boolean): ReceiptNote {
      if (s.without?.some((w) => w.symbol === symbol)) return FLOW_NOTES.tooSmall;
      if (s.unpriced?.length)
        return s.unpriced.includes(symbol)
          ? FLOW_NOTES.noFigure
          : oneToken(segment({ ...s, unpriced: undefined }, side, when, isLive));
      const whole = segment(s, side, when, isLive);
      return m.alone?.[side] ? whole : oneToken(whole);
    },
  };
}

/** The note of a price line's figure on a day: a family's own, the nearest
 *  price's where the day has none, or what the line is. */
export function priceNote(
  s: PriceSeries & { health?: true },
  day: { carried?: boolean; near?: boolean },
  m: FlowModel | null,
): ReceiptNote {
  if (s.health) return riskOf(m).health;
  // An event series holds its value until the next event moves it.
  if (day.carried && !(s.note && s.grain === "event")) return day.near ? FLOW_NOTES.priceNear : FLOW_NOTES.priceLast;
  return s.note ?? (s.here ? FLOW_NOTES.share : FLOW_NOTES.price);
}

/** The note of the line a position can be liquidated at: a figure of its own
 *  in a health view, an asset's price elsewhere. */
export const levelNote = (s: PriceSeries & { health?: true }, m: FlowModel | null): ReceiptNote =>
  s.level?.note ?? (s.health ? riskOf(m).line : riskOf(m).level);

const riskOf = (m: FlowModel | null) => riskSentences(m ? nounsOf(m) : LENDING);
