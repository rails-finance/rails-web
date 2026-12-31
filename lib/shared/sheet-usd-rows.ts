// The dollar cells of a lending family's event sheet (ui-jobs 743): each
// figure is its rows' cents, shown to the dollar. An amount at a market's
// price is one shown product (lib/shared/holder-usd-receipt.ts); a side's
// total, or its interest since the last event, the sum of its markets'
// products, each price named with its block; Market move the difference of
// those sums. A market with no price draws "—" and names the asset, with no
// partial sum. Used by the cToken family's sheets (Compound V2, Moonwell,
// Dolomite), the Comet sheet and the Aave family's.

import { balanceNote, leavesOutUnpriced } from "./event-notes";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import { FACE_WORDS, holderUsdReceipt } from "@/lib/shared/holder-usd-receipt";
import { centsOf, exactDifference, shownUsd } from "@/lib/shared/shown-usd";
import { PRICE_NOTES } from "@/lib/shared/event-notes";
import { withoutWords } from "@/lib/shared/left-out";
import { listWords, NO_FIGURE, noPriceWords } from "@/lib/shared/flows-sum";
import { pricedApart } from "@/lib/shared/market-balances";
import { oldPriceLine, STALE_FLOOR_USD, type FlowSide, type OldPriceNote } from "@/lib/shared/flows-timeline";
import type { AssetBalance } from "@/lib/shared/flow-focus";
import { DIFFERENCE_NOTE, formatUsdValue, numberText } from "@/lib/utils/format";

/** Dollars as the sheet prints them: cents under $10, whole dollars above,
 *  "< $0.01" for an amount under a cent ("−< $0.01" for a loss), and $0.00 for
 *  zero alone; `signed` puts "+" on a gain (a loss always reads "−"). The
 *  totals add `cents`; `exact`, the amount before that rounding, decides the
 *  words under a cent. */
export function sheetUsd(cents: number, signed = false, exact = cents): string {
  const small = Math.abs(exact);
  if (small > 0 && small < 0.01) return `${exact < 0 ? "−" : ""}${formatUsdValue(small)}`;
  // Rounded figures less one another can miss the difference: the exact one
  // says whether it is zero, and which way it goes.
  const v = exact === 0 || cents === 0 || exact > 0 !== cents > 0 ? centsOf(exact) : cents;
  const a = Math.abs(v);
  const body =
    a < 10
      ? numberText(a, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : numberText(a, { maximumFractionDigits: 0 });
  const zero = !/[1-9]/.test(body);
  return `${zero ? "" : v < 0 ? "−" : signed ? "+" : ""}$${body}`;
}

/** A market's amount and the price the sheet values it at. */
export interface PricedAmount {
  symbol: string;
  /** Signed: a change, or interest, may be negative. */
  amount: number;
  /** USD per token; null where no price stands. */
  price: number | null;
  block?: number | null;
  priceNote?: string;
  /** With no price: why (`AssetBalance`). */
  noPrice?: AssetBalance["noPrice"];
  /** A $1 face the protocol defines (crvUSD), not a read. */
  face?: boolean;
  /** A balance the event left alone, grown to its block (`AssetBalance`). */
  grown?: true;
  /** The amount by market, where the asset is held in more than one. */
  markets?: readonly (Omit<PricedAmount, "symbol" | "markets"> & { market: string })[];
}

/** What `grownNote` says of a side's balance. */
export const grownNote = (side: FlowSide): string =>
  `the market's ${side === "collateral" ? "supply" : "debt"} at its last event, with interest to this event's block`;

/** The receipt of a balance the event left alone. */
export const grownProv = (side: FlowSide, sym: string): Provenance => ({
  kind: "chain-derived",
  words: balanceNote(side === "collateral" ? "supply" : "debt", "after", "transaction", "account"),
  summary: `${sym} ${side === "collateral" ? "supplied" : "owed"} after this event, which left the market alone. The ${side === "collateral" ? "supply" : "debt"} at the market's last event, with the interest its index added by this block. The index is estimated between its readings either side of the block: the account's events in the market, and the latest read after the last of them.`,
});

/** A dollar cell: its text, its receipt, and its cents (null: no figure). */
export interface UsdCell {
  text: string;
  info: Provenance;
  usd: number | null;
  /** `usd` before it was rounded to the cent; unset where it was not rounded. */
  exact?: number;
  /** A total of the priced assets alone (`sideTotals`). `usd` is null, so
   *  that no figure is worked out from it. */
  partial?: PartialTotal;
}

/** What a total leaves out: the words beside it, its cents, and the cell that
 *  stands where the total may not be stated without them. */
export interface PartialTotal {
  words: string;
  /** The same in full, for the tip and the receipt: each amount, and why it has no price. */
  note: string;
  /** Each asset it leaves out, for its row (`leftOutRows`, components/shared/partial-total.tsx). */
  out: readonly PricedAmount[];
  cents: number;
  whole: { text: string; info: Provenance };
}

/** A dollar figure to the cent, "−" leading a loss: the exact value a dollar cell keys on. */
export const signedCents = (v: number): string => `${v < 0 ? "−" : ""}${formatUsdValue(Math.abs(v))}`;

/** A cell as a sheet row's dollar figure, carrying its cents. */
export const cellOf = (
  c: UsdCell,
): { text: string; info: Provenance; cents?: number; exact?: number; value?: string; partial?: PartialTotal } => ({
  text: c.text,
  info: c.info,
  ...(c.usd != null ? { cents: c.usd } : {}),
  ...(c.usd != null && c.exact != null ? { exact: c.exact } : {}),
  ...(c.partial ? { value: signedCents(c.partial.cents), partial: c.partial } : {}),
});

/** A dollar figure's face, its cents, and the amount before that rounding. */
export interface DollarParts {
  text: string;
  cents: number;
  exact: number;
}

/** A $1-face amount's face and cents (BOLD, LUSD, DAI, fxUSD at $1): the
 *  amount to six decimals at $1, to the cent. The cell keeps its receipt. */
export const faceParts = (amount: number, signed = false): DollarParts =>
  centsParts(shownUsd(amount, 1), amount, signed);

/** A figure in its rows' cents, with the amount before that rounding. */
export const centsParts = (cents: number, exact: number, signed = false): DollarParts => ({
  text: sheetUsd(cents, signed, exact),
  cents,
  exact,
});

/** A receipt's figure as a sheet cell, signed where the amount is. */
export const receiptParts = (r: { prov: Provenance; usd: number; exact: number }, sign = 1) => ({
  ...centsParts(sign < 0 ? -r.usd : r.usd, sign < 0 ? -r.exact : r.exact),
  info: r.prov,
});

/** One amount at a price named with its block, as a sheet cell. */
export const priceCell = (
  what: string,
  a: PricedAmount,
  o: { amountNote: string; via: string; signed?: boolean; words?: ReceiptNote },
): { text: string; info: Provenance; cents?: number } => cellOf(amountsUsd(what, [a], o));

/** A cell with no figure: "—", naming the assets with no price. */
export const noFigureCell = (what: string, symbols: string[]): UsdCell => ({
  text: NO_FIGURE,
  info: { kind: "derived", summary: `${what}. No dollar figure: ${noPriceWords([...new Set(symbols)])}.` },
  usd: null,
});

/** Why a side has no dollar total: its assets with no price. */
export const noTotalWords = (what: string, balances: readonly PricedAmount[]): string =>
  amountsUsd(what, balances, { amountNote: "", via: "" }).info?.summary ?? "";

const hasPrice = (x: PricedAmount): boolean => x.price != null && x.price > 0;
const holds = (x: PricedAmount): boolean => Math.abs(x.amount) > 1e-12;

/** Why an asset has no price near the event. */
const whyNoPrice = (x: PricedAmount): string =>
  typeof x.noPrice === "object"
    ? `the nearest ${x.symbol} price is ${x.noPrice.far}, more than 7 days from this event`
    : x.noPrice === "none"
      ? `the oracle gave no ${x.symbol} price near this event`
      : x.noPrice === "unread"
        ? `the ${x.symbol} price near this event was not read`
        : x.noPrice === "unasked"
          ? `the page did not ask for the ${x.symbol} price at this event, and read none near it`
          : `${x.symbol} has no price at this block`;

/** What a side's totals stand at, in a receipt's words. */
export const TOTAL_AT = { before: "before this event", after: "after this event" } as const;

/** A side's totals before and after an event. Where both leave out the same
 *  collateral for want of a price, and the event moved none of it, each is the
 *  sum of the rest and names what it leaves out. Otherwise, and on a debt, a
 *  total with an unpriced asset is a dash (`amountsUsd`). */
export function sideTotals(
  side: FlowSide,
  xs: { before: readonly PricedAmount[]; after: readonly PricedAmount[] },
  /** The symbols the event moved. */
  moved: readonly string[],
  o: (at: string) => { amountNote: string; via: string; grownNote?: string; words?: ReceiptNote },
): { before: UsdCell; after: UsdCell } {
  const cell = (at: "before" | "after", of: readonly PricedAmount[]) =>
    amountsUsd(`${side === "collateral" ? "Collateral" : "Debt"} ${TOTAL_AT[at]}, in USD`, of, o(TOTAL_AT[at]));
  const whole = { before: cell("before", xs.before), after: cell("after", xs.after) };
  const gone = (of: readonly PricedAmount[]) => of.filter((x) => holds(x) && !hasPrice(x));
  const names = (of: readonly PricedAmount[]) => [...new Set(gone(of).map((x) => x.symbol))].sort();
  const stated = (of: readonly PricedAmount[]) =>
    of.every((x) => Number.isFinite(x.amount)) && of.some((x) => holds(x) && hasPrice(x));
  const out = names(xs.after);
  if (
    side === "debt" ||
    out.length === 0 ||
    names(xs.before).join() !== out.join() ||
    out.some((s) => moved.includes(s)) ||
    !stated(xs.before) ||
    !stated(xs.after)
  )
    return whole;
  const rest = (at: "before" | "after"): UsdCell => {
    const c = cell(
      at,
      xs[at].filter((x) => !gone(xs[at]).includes(x)),
    );
    if (c.usd == null) return whole[at];
    const left = gone(xs[at]).map((x) => ({ amount: numberText(x.amount, { maximumFractionDigits: 20 }), x }));
    // The balance is a double: past 14 digits its last ones are noise.
    const long = left.some((l) => l.amount.replace(/\D/g, "").replace(/^0+/, "").length > 14);
    const note = `The total leaves out ${left.map((l) => `${l.amount} ${l.x.symbol}: ${whyNoPrice(l.x)}`).join("; and ")}.${long ? ` ${DIFFERENCE_NOTE}` : ""}`;
    const partWords = c.info.words ? { words: leavesOutUnpriced(c.info.words) } : {};
    return {
      text: c.text,
      info: { ...c.info, ...partWords, summary: `${c.info.summary} ${note}` },
      usd: null,
      partial: {
        words: withoutWords(out),
        note,
        out: gone(xs[at]),
        cents: c.usd,
        whole: { text: whole[at].text, info: whole[at].info },
      },
    };
  };
  return { before: rest("before"), after: rest("after") };
}

/** The amounts at their prices, summed: one row per market, the figure the
 *  sum of the shown products. No figure where a market has no price. */
export function amountsUsd(
  what: string,
  xs: readonly PricedAmount[],
  o: { amountNote: string; via: string; signed?: boolean; grownNote?: string; words?: ReceiptNote },
): UsdCell {
  // An amount not read is no figure, never "Nothing held".
  const unread = xs.filter((x) => !Number.isFinite(x.amount)).map((x) => x.symbol);
  if (unread.length)
    return {
      text: NO_FIGURE,
      info: {
        kind: "derived",
        summary: `${what}. No dollar figure: ${listWords([...new Set(unread)])} ${unread.length > 1 ? "have" : "has"} no amount read.`,
      },
      usd: null,
    };
  const live = xs.filter(holds);
  const unpriced = live.filter((x) => !hasPrice(x));
  const why = unpriced[0]?.noPrice;
  if (unpriced.some((x) => typeof x.noPrice === "object")) {
    const far = unpriced.map((x) => whyNoPrice({ ...x, noPrice: x.noPrice ?? "unread" }));
    return {
      text: NO_FIGURE,
      info: { kind: "derived", summary: `${what}. No dollar figure: ${[...new Set(far)].join("; ")}.` },
      usd: null,
    };
  }
  if (why && unpriced.every((x) => x.noPrice === why)) {
    const names = [...new Set(unpriced.map((x) => x.symbol))];
    const prices = `${listWords(names)} ${names.length > 1 ? "prices" : "price"}`;
    const reason =
      why === "none"
        ? `the oracle gave no ${prices} near this event`
        : why === "unasked"
          ? `the page did not ask for the ${prices} at this event, and read none near it`
          : `the ${prices} near this event ${names.length > 1 ? "were" : "was"} not read`;
    return { text: NO_FIGURE, info: { kind: "derived", summary: `${what}. No dollar figure: ${reason}.` }, usd: null };
  }
  if (unpriced.length)
    return noFigureCell(
      what,
      unpriced.map((x) => x.symbol),
    );
  // Two markets at two prices: a line each, by the market's name.
  const lines = live.flatMap((x): (PricedAmount & { label?: string })[] => {
    const apart = pricedApart(x);
    return apart
      ? apart
          .filter((m) => Math.abs(m.amount) > 1e-12)
          .map(({ market, ...m }) => ({ ...m, symbol: x.symbol, label: `${x.symbol} in ${market}` }))
      : [x];
  });
  if (live.length === 0) return { text: "$0", info: { kind: "derived", summary: `${what}. Nothing held.` }, usd: 0 };
  // One sign across the legs: the receipt states magnitudes, the cell the sign.
  const sign = lines.every((x) => x.amount <= 0) ? -1 : 1;
  const mixed = lines.some((x) => Math.sign(x.amount) !== sign && x.amount !== 0);
  const { prov, usd, exact } = holderUsdReceipt({
    what,
    legs: lines.map((x) => ({
      token: x.symbol,
      ...(x.label ? { label: x.label } : {}),
      amount: mixed ? x.amount : Math.abs(x.amount),
      amountNote: (x.grown && o.grownNote) || o.amountNote,
      price: x.price as number,
      priceNote: x.priceNote ?? (x.block != null ? `the price at block ${numberText(x.block)}` : "the price"),
      ...(x.face ? { face: true } : {}),
    })),
    blocksPerRow: true,
    byValue: lines.length > 1,
    via: o.via,
    caveat: FACE_WORDS,
    shownAs: (u, before) => sheetUsd(mixed ? u : sign * u, o.signed, mixed ? before : sign * before),
  });
  const v = mixed ? usd : sign * usd;
  const before = mixed ? exact : sign * exact;
  return {
    text: sheetUsd(v, o.signed, before),
    info: o.words ? { ...prov, words: o.words } : prov,
    usd: v,
    exact: before,
  };
}

/** A figure as one total less others, each a sum of shown products, to the
 *  cent; no figure where any of them has none. */
function differenceUsd(
  what: string,
  summary: string,
  formula: string,
  words: ReceiptNote | undefined,
  from: { label: string; cell: UsdCell },
  less: { label: string; cell: UsdCell }[],
): UsdCell {
  const parts = [from, ...less];
  if (parts.some((p) => p.cell.usd == null))
    return {
      text: NO_FIGURE,
      info: { kind: "derived", summary: `${what}. No dollar figure: a total beside it has none.` },
      usd: null,
    };
  const v = centsOf(less.reduce((a, p) => a - (p.cell.usd as number), from.cell.usd as number));
  const exactOf = ({ cell }: { cell: UsdCell }) => cell.exact ?? (cell.usd as number);
  const exact = exactDifference(less.reduce((a, p) => a - exactOf(p), exactOf(from)));
  const text = sheetUsd(v, true, exact);
  return {
    text,
    usd: v,
    exact,
    info: {
      kind: "chain-derived",
      pclass: "oracle",
      ...(words ? { words } : {}),
      summary: `${what}. ${summary} No token moved.`,
      formula,
      inputs: [
        ...parts.map((p) => ({
          label: p.label,
          value: signedCents(p.cell.usd as number),
          kind: "chain-derived" as const,
          pclass: "oracle" as const,
        })),
        {
          label: "difference",
          value: signedCents(v),
          kind: "derived",
          step: true,
          note: `to the cent, shown as ${text}`,
        },
      ],
    },
  };
}

/** Market move: the side's total before this transaction less its total at
 *  the last event and the interest since, each a sum of shown products; no
 *  figure where any of them has none. */
export function marketMoveUsd(what: string, before: UsdCell, last: UsdCell, interest: UsdCell | null): UsdCell {
  return differenceUsd(
    what,
    `The total before this transaction less the total at the last event${interest ? " and the interest since" : ""}, each the sum of its markets' amounts times their prices as shown: the change the prices made to the balances held between the two.`,
    interest ? "before − last event − interest" : "before − last event",
    interest ? PRICE_NOTES.marketMoveInterest : PRICE_NOTES.marketMove,
    { label: "before this event", cell: before },
    [{ label: "at the last event", cell: last }, ...(interest ? [{ label: "interest since", cell: interest }] : [])],
  );
}

/** Market move across a group of events: the side after the last less the
 *  side before the first, the moves and the interest, each a sum of shown
 *  products. */
export function groupMoveUsd(after: UsdCell, before: UsdCell, moved: UsdCell, interest: UsdCell | null): UsdCell {
  return differenceUsd(
    "Market move across these events",
    "The side after the last event less the side before the first, the moves and the interest, each the sum of its assets' amounts times the prices their rows carry, as shown: what the prices changed.",
    interest ? "after − before − moves − interest" : "after − before − moves",
    interest ? PRICE_NOTES.groupMoveInterest : PRICE_NOTES.groupMove,
    { label: "after these events", cell: after },
    [
      { label: "before the group", cell: before },
      { label: "the moves", cell: moved },
      ...(interest ? [{ label: "interest", cell: interest }] : []),
    ],
  );
}

/** What a side's dollars rest on, where a balance worth naming is at an old
 *  price: the chart's label for that day, in the chart's words. */
export function oldPriceOf(balances: readonly AssetBalance[]): OldPriceNote | null {
  const old = balances.flatMap(({ symbol, amount, price, pricedAt }) =>
    pricedAt != null && price != null && shownUsd(amount, price) >= STALE_FLOOR_USD ? [{ symbol, pricedAt }] : [],
  );
  return old.length > 0 ? { word: "Old price", lines: [oldPriceLine(old, true)] } : null;
}
