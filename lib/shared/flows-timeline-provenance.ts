// Receipts for the date scrubber's figures (components/shared/
// lifetime-flows-scrubber.tsx). Each states what the figure sums and to which
// date; a segment's tip lists its assets.

import type { Provenance, ProvInput } from "@/components/shared/provenance";
import type { FlowAssetHeld, FlowLeg, FlowSegment, FlowSide, FlowUnit, MarketMove } from "@/lib/shared/flows-timeline";
import { FACE_WORDS as FACE, holderUsdReceipt, type UsdLeg } from "@/lib/shared/holder-usd-receipt";
import type { AssetBalance } from "@/lib/shared/flow-focus";
import { pricedApart } from "@/lib/shared/market-balances";
import {
  leftOutOf,
  leftOutWords,
  listWords,
  noHeldWords,
  noPriceWords,
  noUnitFigure,
  segLeftOut,
} from "@/lib/shared/flows-sum";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import { amountText, centsOf, faceAmount, factorText, shownUsd } from "@/lib/shared/shown-usd";
import { formatUsdValue } from "@/lib/utils/format";

// ── The rows behind a line (ui-jobs 743) ─────────────────────────────────────
// A line whose legs carry their parts states every leg: its amount, its price
// as shown at its block with the price's source, their product to the cent,
// largest first, and the sum the line draws. Legs under a cent, and those past
// the first LEG_CAP, sit behind the dust control. A line holding an unpriced
// leg states no sum. The rows are built when the receipt opens (`key`).

/** Legs shown before the dust control. */
const LEG_CAP = 12;

const blockWords = (b: number | null | undefined) => (b != null ? `block ${b.toLocaleString("en-US")}` : null);

/** "WETH at block 23,456,789", told apart where two legs share one. */
function legLabels(legs: readonly FlowLeg[]): string[] {
  const seen = new Map<string, number>();
  return legs.map((l) => {
    const at = blockWords(l.block);
    const token = `${l.symbol ?? "Token"}${l.market ? ` in ${l.market}` : ""}`;
    const base = l.sumOf
      ? `${token} ${l.sumOf.which}`
      : `${token} ${at ? `at ${at}` : "at a block this read does not name"}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n > 1 ? `${base} (${n})` : base;
  });
}

const signedCents = (v: number): string => `${v < 0 ? "−" : ""}${formatUsdValue(Math.abs(v))}`;

/** A line's legs as one short key: an FNV-1a hash over each leg's symbol,
 *  amount, price and block, so two lines with the same count and sum differ. */
function legsKey(legs: readonly FlowLeg[]): string {
  let h = 0x811c9dc5;
  for (const l of legs)
    for (const ch of `${l.symbol ?? ""}|${l.amount ?? ""}|${l.price ?? ""}|${l.block ?? (l.sumOf ? `${l.sumOf.which}|${l.usd}` : "")};`) {
      h ^= ch.charCodeAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  return `${legs.length}:${h.toString(16)}`;
}

const eventsWords = ({ events, whose }: NonNullable<FlowLeg["sumOf"]>): string =>
  events === 1 ? "the amount its event moved" : `${whose} total of ${events.toLocaleString("en-US")} events`;

/** A stated leg's rows: its amount, and the figure the chain states, with
 *  no price and no product. */
function statedLegRows(legs: readonly FlowLeg[], labels: string[]): ProvInput[] {
  return legs.flatMap((l, i): ProvInput[] =>
    l.stated
      ? [
          {
            label: `${labels[i]} amount`,
            value: `${amountText(l.amount ?? 0)} ${l.symbol ?? ""}`.trim(),
            ...(l.sumOf ? { kind: "derived" as const } : { kind: "chain" as const, pclass: "indexed" as const }),
            note: l.sumOf ? eventsWords(l.sumOf) : "the amount its event moved",
          },
          {
            label: `${labels[i]} value`,
            value: formatUsdValue(l.usd ?? 0),
            ...(l.sumOf ? { kind: "derived" as const } : { kind: "chain" as const, pclass: "emitted" as const }),
            note: l.priceNote,
          },
        ]
      : [],
  );
}

/** The sum row over every leg's cents. */
const sumRow = (legs: readonly FlowLeg[]): ProvInput => ({
  label: "sum",
  value: formatUsdValue(centsOf(legs.reduce((a, l) => a + (l.usd ?? 0), 0))),
  kind: "derived",
  step: true,
});

/** A receipt whose rows are built on first read, when it opens; `key`
 *  stands for them in the registry's signature. */
function lazyProv(base: Omit<Provenance, "inputs" | "key">, key: string, build: () => ProvInput[]): Provenance {
  let rows: ProvInput[] | null = null;
  const p = { ...base, key } as Provenance;
  Object.defineProperty(p, "inputs", { enumerable: true, get: () => (rows ??= build()) });
  return p;
}

/** A line's legs as receipt rows, and their sum. */
function legRows(all: readonly FlowLeg[], what: string): ProvInput[] {
  // A leg with no dollars is named after the sum it is left out of.
  const out = all.filter((l) => l.leftOut && l.usd == null);
  if (out.length > 0) {
    const labels = legLabels(out);
    const counted = all.filter((l) => !out.includes(l));
    return [
      ...(counted.length > 0 ? legRows(counted, what) : []),
      ...out.map(
        (l, i): ProvInput => ({
          label: `${labels[i]}, left out`,
          value: `${amountText(l.amount ?? 0)} ${l.symbol ?? ""}`.trim(),
          kind: "chain",
          pclass: "indexed",
          note: l.priceNote,
        }),
      ),
    ];
  }
  const legs = all;
  const labels = legLabels(legs);
  const priced = legs.filter((l) => !l.stated);
  const statedRows = statedLegRows(legs, labels);
  if (priced.length === 0) return [...statedRows, sumRow(legs)];
  const { prov } = holderUsdReceipt({
    what,
    legs: priced.map((l) => ({
      token: l.symbol ?? "Token",
      label: labels[legs.indexOf(l)],
      amount: l.amount ?? 0,
      amountNote: "the amount its event moved",
      price: l.price ?? 0,
      priceNote: l.priceNote ?? "the price at its block",
      ...(l.face ? { face: true } : {}),
    })),
    via: "",
    byValue: true,
    blocksPerRow: true,
  });
  // A stated leg's rows join the priced legs', and the sum is all of them.
  const rows = statedRows.length
    ? [...(prov.inputs ?? []).filter((r) => r.label !== "sum"), ...statedRows, sumRow(legs)]
    : (prov.inputs ?? []);
  // Past the first LEG_CAP legs (largest first), the rest sit behind the
  // dust control with those under a cent.
  const order: string[] = [];
  return rows.map((r) => {
    const leg = labels.find((l) => r.label.startsWith(`${l} `));
    if (leg && !order.includes(leg)) order.push(leg);
    return leg && order.indexOf(leg) >= LEG_CAP ? { ...r, dust: true as const } : r;
  });
}

/** A served series' line: what the server sums it from, and the events it leaves
 *  out for want of a price; or no figure, where those are all of them. */
export function servedLineProv(
  label: string,
  when: string,
  served: string,
  of: Pick<FlowSegment, "leftOutBy" | "unpriced">,
): Provenance {
  const out = leftOutWords(segLeftOut(of));
  const why = of.unpriced?.length
    ? ` No dollar figure: ${noPriceWords(of.unpriced)}, nor within ${NEAR_DAYS} days.`
    : "";
  return { kind: "derived", summary: `${label} ${when}. ${served}${why || (out && ` ${out}.`)}` };
}

/** A line's receipt from its legs: each amount × price at its block, the
 *  products summed; or, with an unpriced leg, the assets with no price and
 *  no sum. */
export function legsProv(
  label: string,
  when: string,
  legs: readonly FlowLeg[],
  unpriced?: readonly string[],
): Provenance {
  if (unpriced?.length) {
    const names = [...unpriced];
    return {
      kind: "derived",
      summary: `${label} ${when}. No dollar figure: ${noPriceWords(names)}, so the line is not summed.`,
      via: "the position's events · each leg × its price at its block",
      inputs: [
        {
          label: names.length > 1 ? "assets with no price" : "asset with no price",
          value: listWords(names),
          kind: "derived",
          note: `${legs.filter((l) => l.price == null).length} of the line's ${legs.length} legs`,
        },
      ],
    };
  }
  const key = legsKey(legs);
  const what = `${label} ${when}`;
  const out = leftOutWords(leftOutOf(legs));
  const left = out ? ` ${out}.` : "";
  if (legs.some((l) => l.sumOf))
    return lazyProv(
      {
        kind: "chain-derived",
        pclass: "oracle",
        summary: `${what}. It adds up each asset's totals. A total names how many events are in it, each counted at its amount times the price at its block.${left} ${FACE}`,
        via: "the position's events · each at its price at its block · added up by the server",
        formula: "Σ totals",
      },
      key,
      () => legRows(legs, what),
    );
  return lazyProv(
    {
      kind: "chain-derived",
      pclass: "oracle",
      summary: `${what}. ${legs.length > 1 ? "Each token's amount times its price, summed" : "The amount times the price"}, each price at the block its row names.${left} ${FACE}`,
      via: "the position's events · each leg × its price at its block · summed",
      formula: legs.length > 1 ? "Σ amount × price" : "amount × price",
    },
    key,
    () => legRows(legs, what),
  );
}

/** Market move in cents: what is held or owed to the cent less the lines
 *  above it, each a sum of shown products; or no figure, and why. */
export function marketMoveProv(label: string, side: FlowSide, when: string, m: MarketMove): Provenance {
  const held = side === "collateral" ? "held" : "owed";
  if ("none" in m) return { kind: "derived", summary: `${label} ${when}. ${m.none}` };
  return {
    kind: "chain-derived",
    summary: `${label} ${when}. What the position has ${held}, its amount times its price as shown, less the lines above it, each the sum of its legs' shown products: the change in the prices since the flows. No token moved. ${FACE}`,
    formula: `${held} − Σ lines`,
    inputs: [
      {
        label: held,
        value: formatUsdValue(m.held),
        kind: "chain-derived",
        pclass: "oracle",
        note: "amount × price as shown, to the cent",
      },
      { label: "lines", value: signedCents(m.lines), kind: "derived", note: "the lines above, each to the cent" },
      { label: "difference", value: signedCents(m.cents), kind: "derived", step: true },
    ],
  };
}

/** What a live balance no read states is. */
const ESTIMATED = "an estimate: the balance after its last event, grown by the market's interest to now";

/** A past day's held figure from its rows: each asset's balance after its
 *  last event by then (grown by its index where the family has one) × the
 *  price that day as shown, named with its block. The state card
 *  (components/shared/flow-moment-card.tsx) states its figures with it. */
export function heldDayProv(
  label: string,
  when: string,
  rows: readonly FlowAssetHeld[],
  /** The face the figure prints as, given its cents. */
  shownAs?: (usd: number) => string,
): Provenance {
  const priced = rows.filter((r) => r.priced?.price != null && (r.amount ?? 0) > 0);
  const day = (d: number) =>
    new Date(d * 86_400_000).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  return holderUsdReceipt({
    what: when === "now" ? `${label} now` : `${label} at ${when}`,
    legs: priced.map((r) => {
      const p = r.priced!;
      const at = p.block != null ? `block ${p.block.toLocaleString("en-US")}` : null;
      // The live stop's rows: the balance the live read states at its price
      // (a $1 face at $1).
      if (p.live != null)
        return p.face
          ? {
              token: r.symbol,
              amount: r.amount ?? 0,
              amountNote: "the balance the live read states",
              price: 1,
              priceNote: `1 ${r.symbol} is counted as $1`,
              face: true,
            }
          : {
              token: r.symbol,
              amount: r.amount ?? 0,
              amountNote: r.estimated ? ESTIMATED : "the balance the live read states",
              price: p.price as number,
              priceNote: p.live,
            };
      // A side counted at its $1 face: the recorded debt with the interest
      // built on it since, at $1.
      // Three rows: the recorded debt, the factor its rate built on it to
      // the day, and their product.
      if (p.face)
        return {
          token: r.symbol,
          before: [
            {
              label: `${r.symbol} recorded debt`,
              value: `${amountText(r.amount ?? 0)} ${r.symbol}`,
              kind: "chain" as const,
              pclass: "indexed" as const,
              note: "the debt its last event recorded",
            },
            {
              label: `${r.symbol} interest factor`,
              value: factorText(p.price as number),
              kind: "chain-derived" as const,
              note: p.factorNote
                ? `the interest built on the recorded debt to the close of ${day(p.day)}, ${p.factorNote}`
                : `the interest its rate built on the recorded debt to the close of ${day(p.day)}`,
            },
          ],
          amount: faceAmount(r.amount ?? 0, p.price as number),
          amountNote: "recorded debt × interest factor",
          amountKind: { kind: "derived" as const, pclass: undefined },
          price: 1,
          priceNote: `1 ${r.symbol} is counted as $1`,
          face: true,
        };
      return {
        token: r.symbol,
        amount: r.amount ?? 0,
        amountNote: r.estimated
          ? ESTIMATED
          : r.grown
            ? "the balance after its last event, grown by its index to the day"
            : "the balance after its last event by then",
        price: p.price as number,
        priceNote: p.series
          ? `the daily store's price at the close of ${day(p.day)}, ${at ?? "a block the daily store's route does not name"}`
          : `the price its last event carried, ${at ?? "at a block this read does not name"}`,
      };
    }),
    via: `the position's balances · each asset's balance × ${when === "now" ? "its price now" : "its price that day"} · summed`,
    byValue: true,
    blocksPerRow: true,
    caveat: FACE,
    ...(shownAs ? { shownAs } : {}),
  }).prov;
}

interface HeldAsset {
  symbol: string;
  amount: number;
  price: number;
  block: number | null;
  priceNote?: string;
  markets?: AssetBalance["markets"];
}

/** A held asset's amount and price: a line for each market where two hold it at
 *  two prices. */
export function heldLegs(h: HeldAsset, unsaid: string): UsdLeg[] {
  const leg = (x: { amount: number; price: number | null; priceNote?: string }): UsdLeg => ({
    token: h.symbol,
    amount: x.amount,
    amountNote: "the balance once the event's transaction had run",
    price: x.price as number,
    priceNote: x.priceNote ?? unsaid,
  });
  const apart = pricedApart(h);
  return apart
    ? apart.filter((m) => m.amount > 0).map((m) => ({ ...leg(m), label: `${h.symbol} in ${m.market}` }))
    : [leg(h)];
}

/** What a side holds or owes as one asset's amount times its price, as
 *  shown, the price at its block. */
export function heldUsdProv(label: string, when: string, h: HeldAsset): Provenance {
  return holderUsdReceipt({
    what: `${label} ${when}`,
    legs: heldLegs(h, blockWords(h.block) ? `the price at ${blockWords(h.block)}` : "the latest block's price"),
    block: h.block,
    blocksPerRow: pricedApart(h) != null,
    via: "the position's balance × the price at the block",
    caveat: FACE,
  }).prov;
}

/** `when` is "now" at the live stop, else "the end of 9 Nov 2025". `daily`:
 *  held assets are valued at a daily price series. */
export function flowSegmentProv(
  s: FlowSegment,
  side: FlowSide,
  when: string,
  isLive: boolean,
  daily = false,
  /** The side's token on a unit model: its figures carry no dollar rows. */
  unit?: FlowUnit,
  /** The face the surface prints the figure as, given its cents ("$51K"). */
  shownAs?: (usd: number) => string,
): Provenance {
  const held = side === "collateral" ? "held" : "owed";
  if (unit && s.unpriced?.length)
    return {
      kind: "derived",
      summary: `${s.label} ${isLive ? "now" : `${s.fill === "held" ? "at" : "up to"} ${when}`}. ${noUnitFigure(s.unpriced, unit, s.notRead)}`,
    };
  if (s.legs && (s.fill === "in" || s.fill === "out"))
    return legsProv(s.label, isLive ? "now" : `up to ${when}`, s.legs, s.unpriced);
  if (s.market) return marketMoveProv(s.label, side, isLive ? "now" : `at ${when}`, s.market);
  // A served series' line: what the server sums it from, and no oracle claim.
  if (s.served && (s.fill === "in" || s.fill === "out")) return servedLineProv(s.label, `up to ${when}`, s.served, s);
  // A past day's held figure: each asset's balance × that day's price as
  // shown, at its block, summed; or no figure, naming the asset (ui-jobs 743).
  if (s.fill === "held" && s.unpriced?.length && !unit)
    return {
      kind: "derived",
      summary: isLive
        ? `${s.label} now. No dollar figure: ${noHeldWords(s.unpriced, s.unread)}.`
        : `${s.label} at ${when}. No dollar figure: ${noHeldWords(s.unpriced, s.unread)}.`,
    };
  // A held figure in rows, the live stop's too (ui-jobs 743).
  if (s.fill === "held" && !unit && s.heldRows?.some((r) => r.priced?.price != null))
    return heldDayProv(s.label, isLive ? "now" : when, s.heldRows, shownAs);
  if (s.fill === "held")
    return isLive
      ? {
          kind: "chain-derived",
          summary: `${s.label}. Each asset the position has ${held} now, at the oracle price now, added up. The segment's tip lists them.`,
          rule: "Each balance times its price, added up.",
        }
      : s.basis
        ? // A model's heldBasis opens in lower case; here it opens a sentence (ui-jobs 1056).
          { kind: "chain-derived", summary: `${s.label} at ${when}. ${s.basis[0].toUpperCase()}${s.basis.slice(1)}` }
        : daily
          ? {
              kind: "chain-derived",
              summary: `${s.label} at ${when}. Each asset's balance after its last event by then, at the last oracle price recorded by the end of that day, added up.`,
              rule: "Each balance times its price at the day's end, added up.",
            }
          : {
              kind: "chain-derived",
              summary: `${s.label} at ${when}. Each asset's balance after its last event by then, at the oracle price that event carried, added up.`,
              rule: "Each balance times its price at its last event, added up.",
            };
  if (s.fill === "estimate")
    return {
      kind: "chain-derived",
      summary: s.key.endsWith("-interest")
        ? `${s.label}. Over the position's whole life, as the Explanation states it.`
        : s.note
          ? `${s.label} at ${when}. The bar's length less the sources beside it: ${s.note}. No token moved.`
          : `${s.label} at ${when}. The bar's length less the sources beside it; what prices and interest added to what came in. No token moved.`,
      rule: s.key.endsWith("-interest") ? undefined : "What came in less the sources beside it.",
    };
  return {
    kind: "chain-derived",
    summary: `${s.label} up to ${when}. Every such flow the position's events record by then, each at the oracle price at its block, added up.`,
    rule: "Each amount times the price at its block, added up.",
  };
}

/** The balancing item in a side's sum: what is held or owed at the date less
 *  every flow above it, printed from the printed figures so the lines add. */
export function flowRemainderProv(
  label: string,
  side: FlowSide,
  when: string,
  note?: string,
  market?: MarketMove,
): Provenance {
  if (market) return marketMoveProv(label, side, when === "now" ? "now" : `at ${when}`, market);
  const held = side === "collateral" ? "held" : "owed";
  const holds = note ? `It is ${note}` : "It holds price changes and interest together";
  return {
    kind: "chain-derived",
    summary: `${label} ${when === "now" ? "now" : `at ${when}`}. The remainder; what the position has ${held} ${when === "now" ? "now" : "at that date"} less every flow above it, each flow valued at the oracle price at its block. ${holds}. No token moved.`,
    rule: `What is ${held} less every flow above.`,
  };
}

/** What was held or owed when the bars' window opens: the first line of a
 *  windowed side's sum; no figure, and why, where an asset held then has no price. */
export function flowOpeningProv(seg: FlowSegment, side: FlowSide, unit?: FlowUnit): Provenance {
  const { label, unpriced, unread } = seg;
  const held = side === "collateral" ? "held" : "owed";
  if (unpriced?.length)
    return {
      kind: "chain-derived",
      summary: `${label}. ${unit ? noUnitFigure(unpriced, unit) : `No dollar figure: ${noHeldWords(unpriced, unread)}.`}`,
    };
  return {
    kind: "chain-derived",
    summary: `${label}. What the position had ${held} at the close of the day before the bars' window opens; each asset's balance after its last event by then, at the last oracle price recorded that day, added up.`,
    rule: "Each balance times its price at the day's end, added up.",
  };
}

/** One asset's part of a segment in the panel: a flow's running total in that
 *  asset, or what is held or owed of it at the date. */
export function flowAssetProv(
  symbol: string,
  s: FlowSegment,
  side: FlowSide,
  when: string,
  isLive: boolean,
  daily = false,
  /** The side's token on a unit model: its figures carry no dollar rows. */
  unit?: FlowUnit,
): Provenance {
  if (unit && s.unpriced?.includes(symbol))
    return {
      kind: "derived",
      summary: `${symbol} ${isLive ? "now" : `at ${when}`}. ${noUnitFigure([symbol], unit, s.notRead)}`,
    };
  // A figure in cents states its rows: the asset's legs on a line, or its
  // balance × the day's price on a past day's held figure (ui-jobs 743).
  if (s.fill === "held" && !unit) {
    const rows = s.heldRows?.filter((r) => r.symbol === symbol && (r.unread || (r.amount ?? 0) > 0));
    if (rows?.length && rows.every((r) => r.priced?.price != null))
      return heldDayProv(`${symbol} ${side === "collateral" ? "held" : "owed"}`, isLive ? "now" : when, rows);
    if (rows?.some((r) => r.unread))
      return {
        kind: "derived",
        summary: `${symbol} ${isLive ? "now" : `at ${when}`}. No dollar figure: ${noHeldWords([symbol], [symbol])}.`,
      };
    if (rows?.some((r) => r.unpriced))
      return { kind: "derived", summary: `${symbol} at ${when}. No dollar figure: ${noPriceWords([symbol])}.` };
  }
  if ((s.fill === "in" || s.fill === "out") && s.legs && !unit) {
    const legs = s.legs.filter((l) => l.symbol === symbol);
    if (legs.length)
      return legsProv(
        `${s.label} in ${symbol}`,
        isLive ? "now" : `up to ${when}`,
        legs,
        legs.some((l) => l.price === null && !l.stated) ? [symbol] : undefined,
      );
  }
  if (s.fill === "held") {
    const held = side === "collateral" ? "held" : "owed";
    return {
      kind: "chain-derived",
      summary: isLive
        ? `${symbol} ${held} now. The position's ${symbol} balance at the oracle price now.`
        : `${symbol} ${held} at ${when}. The ${symbol} balance after its last event by then, at ${daily ? "the last oracle price recorded by the end of that day" : "the oracle price that event carried"}.`,
      rule: daily && !isLive ? "The balance times the price at the day's end." : "The balance times the price.",
    };
  }
  return {
    kind: "chain-derived",
    summary: `${s.label} in ${symbol} up to ${when}. Every ${symbol} flow of this kind the position's events record by then, each at the oracle price at its block, added up.`,
    rule: "Each amount times the price at its block, added up.",
  };
}

/** A figure of an event card's sum in the side's token (lib/shared/flow-focus.ts
 *  `eventTokenSum`): a line's running total, what is held or owed, or the
 *  transaction's move. `when`
 *  is "this event (5 Jul '25)". */
export function flowTokenProv(
  label: string,
  symbol: string,
  when: string,
  figure: "line" | "held" | "move" | "interest",
): Provenance {
  if (figure === "interest")
    return {
      kind: "chain-derived",
      summary: `${label} in ${symbol} at ${when}. The ${symbol} balance at the block less every ${symbol} flow before it; what the reserve's index added.`,
      rule: "The balance less every flow before it.",
    };
  if (figure === "move")
    return {
      kind: "chain-derived",
      summary: `${label}'s move at ${when}. The ${symbol} the event's transaction added or took, its legs added up; the interest built since the last event is not the transaction's.`,
      rule: "The transaction's legs, added up.",
    };
  if (figure === "held")
    return {
      kind: "chain-derived",
      summary: `${label} at ${when}. The ${symbol} balance once the event's transaction had run, as the position's events record it.`,
      rule: "The balance the event records.",
    };
  return {
    kind: "chain-derived",
    summary: `${label} in ${symbol} up to ${when}. Every ${symbol} amount of this kind the position's events record by then, added up. The lines are rounded together to the printed decimals, so they add to the total.`,
    rule: "Every such amount, added up.",
  };
}

/** The interest line of a side's sum by asset in dollars (lib/shared/flow-focus.ts
 *  `eventSideSumByAsset`). */
export function flowInterestUsdProv(label: string, when: string): Provenance {
  return {
    kind: "chain-derived",
    summary: `${label} at ${when}. Each asset's interest in its token (its balance at the block less every flow in it) at the oracle price at the block, an asset no longer held at the price of its latest flow, added up.`,
    rule: "Each asset's balance less its flows, times its price, added up.",
  };
}

/** A figure of an event card's ledger (lib/shared/event-ledger.ts) that
 *  splits a line around the event: the line's earlier movements, the event's
 *  movement, or what was held or owed just before the transaction. `unit` is the
 *  token, or "USD". `when` is "this event (5 Jul '25)". */
export function ledgerPartProv(
  label: string,
  unit: string,
  when: string,
  part: "before" | "event" | "held-before",
): Provenance {
  const usd = unit === "USD";
  if (part === "held-before")
    return {
      kind: "chain-derived",
      summary: `${label} just before ${when}. The ${unit} balance before the event's transaction ran; the balance after it less the transaction's legs.`,
      rule: "The balance after less the transaction's legs.",
    };
  if (part === "event")
    return {
      kind: "chain-derived",
      summary: `${label} at ${when}. The ${usd ? "USD of the" : unit} legs of this kind the event moved, added up${usd ? ", each at the oracle price at its block" : ""}.`,
      rule: usd ? "Each amount times the price at its block, added up." : "The legs, added up.",
    };
  return {
    kind: "chain-derived",
    summary: `${label} up to ${when}. Every amount of this kind the position's events record before this one, added up${usd ? ", each at the oracle price at its block" : ` in ${unit}`}. The rows are rounded together, so they add to the total.`,
    rule: usd ? "Each amount times the price at its block, added up." : "Every such amount, added up.",
  };
}

/** An amount as a number: a number as given, a printed figure ("1,234.5",
 *  "−3") parsed. */
const amountOf = (amount: string | number): number =>
  typeof amount === "number" ? amount : Number(amount.replace(/,/g, "").replace(/^−/, "-"));

/** A $1-face amount's rows (ui-jobs 743): the amount at six decimals, the
 *  face, and their product to the cent, so the receipt rebuilds the cell.
 *  `kind`: the amount's, "chain" unless the sheet works it out ("derived"). */
export function faceRows(
  symbol: string,
  amount: string | number,
  amountRow: { label: string; note?: string; kind?: "chain" | "derived" },
): ProvInput[] {
  const n = Math.abs(amountOf(amount));
  const kind = amountRow.kind ?? "chain";
  if (!Number.isFinite(n))
    return [
      { label: amountRow.label, value: `${amount} ${symbol}`, kind, note: amountRow.note },
      { label: "face", value: "$1", kind: "derived", definition: true, note: `${symbol} redeems at $1` },
    ];
  return [
    { label: amountRow.label, value: `${amountText(n)} ${symbol}`, kind, note: amountRow.note },
    { label: "face", value: "$1", kind: "derived", definition: true, note: `${symbol} redeems at $1` },
    { label: `${amountRow.label} × $1`, value: formatUsdValue(shownUsd(n, 1)), kind: "derived", step: true },
  ];
}

/** A stablecoin debt's dollars at its $1 face, as the event card's Debt
 *  cell and its ledger count it: the debt before or after the event's
 *  transaction, one dollar a token. `amount` is the debt as a number, or
 *  as printed. `market` states the token's market price at the event
 *  (Liquity V2's "BOLD at $0.998842 at this block", ui-jobs 757). */
export function faceUsdProv(
  symbol: string,
  amount: string | number,
  which: "before" | "after",
  market?: string | null,
): Provenance {
  return {
    kind: "derived",
    summary: `Debt ${which} this event in USD. The ${symbol} owed ${which} the transaction at its $1 face, as the Lifetime flows count it.${market ? ` Debt stays at its $1 face. ${market}.` : ""}`,
    formula: "debt × $1",
    inputs: faceRows(symbol, amount, { label: "debt", note: which }),
  };
}

/** An asset's dollar rows in a side's ledger by asset: its interest at
 *  the block's price, or the price's effect on it. */
export function ledgerAssetUsdProv(
  label: string,
  symbol: string,
  when: string,
  part: "interest" | "market",
): Provenance {
  return part === "interest"
    ? {
        kind: "chain-derived",
        summary: `${label} in ${symbol} at ${when}, in USD. The ${symbol} interest (its balance at the block less every flow in it) at the oracle price at the block, or at its latest flow's price where it is no longer held.`,
        rule: "The balance less every flow in it, times the price.",
      }
    : {
        kind: "chain-derived",
        summary: `${label} on ${symbol} at ${when}. The remainder; the ${symbol} balance at the oracle price at the block less every ${symbol} row above it. It is the change in ${symbol}'s price since its flows. No token moved.`,
        rule: "The balance times the price, less every row above.",
      };
}
