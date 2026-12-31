// The shown-values arithmetic every dollar receipt rebuilds its figure with
// (ui-jobs 740, 743): an amount to six decimal places, a price to six
// decimals from $1 up and six significant figures below, each product of the
// two as shown, to the cent. Its one import is the number
// formatter, and lib/shared/holder-usd-receipt.ts re-exports it.
import { numberText } from "../utils/format";

/** Rounded half away from zero: −$1,150.50 and +$1,150.50 both come to
 *  $1,151, so a signed face and its receipt agree. */
export const roundAway = (v: number): number => (v < 0 ? -Math.round(-v) : Math.round(v)) || 0;
/** `v` scaled by `k` with the multiplication's float error taken out
 *  before rounding: 1.005 × 100 is 100.49999999999999 in binary, 100.5 to
 *  fifteen significant figures, so an exact half rounds as the decimal
 *  reads. Fifteen keeps every digit of a scaled amount up to 10^9 tokens
 *  at six decimals. */
// exponent-safe: the string goes back to a Number.
const scaled = (v: number, k: number): number => Number((v * k).toPrecision(15));
/** A dollar figure to the cent, half away from zero. */
export const centsOf = (v: number): number => roundAway(scaled(v, 100)) / 100;
/** An amount as the receipt shows it: six decimal places. */
export const shownAmount = (v: number): number => roundAway(scaled(v, 1e6)) / 1e6;
/** A difference of dollars under this is what is left of two equal amounts
 *  worked out two ways, and counts as zero. Of the saved histories' Market
 *  moves under a cent, those come to $0.00005 at most and the next is $0.0008. */
export const DIFFERENCE_DUST_USD = 0.0001;

/** A difference before rounding, zero where it is under that. */
export const exactDifference = (v: number): number => (Math.abs(v) < DIFFERENCE_DUST_USD ? 0 : v);

/** A price as the receipt shows it: to six decimals from $1 up (so a BTC
 *  price keeps the precision its product needs), six significant figures
 *  below $1. */
export const shownPrice = (v: number): number =>
  // exponent-safe: toPrecision's string goes back to a Number; priceText prints it.
  v === 0 ? 0 : Math.abs(v) >= 1 ? roundAway(scaled(v, 1e6)) / 1e6 : Number(v.toPrecision(6));
const cents = centsOf;
/** A dollar figure from an amount and a price as a receipt shows them: the
 *  product of the shown values, to the cent. Every figure whose receipt shows
 *  its rows is drawn from this. */
export const shownUsd = (amount: number, price: number): number => cents(shownAmount(amount) * shownPrice(price));
/** What a held amount is worth, for a position's figures: `shownUsd`, and the
 *  product before rounding where that comes to $0.00 for an amount above zero,
 *  so the figure prints as "< $0.01". */
export const heldUsd = (amount: number, price: number): number => shownUsd(amount, price) || amount * price;
/** What a card prints for a figure of `usd` that came to `exact` before
 *  rounding: `exact` under a cent, so 0.007 reads "< $0.01" where the figure
 *  is $0.01. Sums, ranks and receipts keep `usd`. */
export const printedUsd = (usd: number, exact: number): number => (exact !== 0 && Math.abs(exact) < 0.01 ? exact : usd);
/** The face a receipt names beside its rounded cent, where a card prints the
 *  amount under a cent instead; null where the two read the same. */
export const underCentFace = (usd: number, exact: number): string | null =>
  printedUsd(usd, exact) === usd ? null : "< $0.01";
/** How a receipt of an amount × a price says its figure is rounded: "to the
 *  cent", and the face where a card prints it under a cent. */
export const toTheCent = (amount: number, price: number): string => {
  const face = underCentFace(shownUsd(amount, price), amount * price);
  return face ? `to the cent, shown as ${face}` : "to the cent";
};
/** Several held figures as one: the sum of their cents, or of the figures
 *  themselves where every one is under half a cent, as their receipt adds them. */
export const heldTotal = (values: number[]): number =>
  cents(values.reduce((s, v) => s + cents(v), 0)) ||
  (values.every((v) => v >= 0) ? values.reduce((s, v) => s + v, 0) : 0);
/** The same product in a numeraire other than the dollar (a Compound V2
 *  liquidation in the oracle's ETH years), to six decimal places. */
export const shownEth = (amount: number, price: number): number =>
  roundAway(scaled(shownAmount(amount) * shownPrice(price), 1e6)) / 1e6;
/** A price composed of two as shown (a collateral's price in the loan token
 *  × the loan token's dollar price), itself as shown: its row multiplies out
 *  from the two factors it prints. `"÷"` divides instead (Compound V2's ETH
 *  years: a market's price in ETH ÷ USDC's price in ETH). */
export const shownComposedPrice = (a: number, b: number, op: "×" | "÷" = "×"): number =>
  shownPrice(op === "÷" ? shownPrice(a) / shownPrice(b) : shownPrice(a) * shownPrice(b));

/** A growth factor as a receipt shows it (the interest a $1-face debt has
 *  built since its event, 1 + …): nine decimal places. */
export const shownFactor = (v: number): number => roundAway(scaled(v, 1e9)) / 1e9;
/** A $1-face debt grown by its factor, as its receipt rows multiply out: the
 *  recorded debt as shown (six decimals) × the factor as shown (nine), the
 *  product in exact integers rounded half away to six decimals, so a vault
 *  of 10^8 DAI multiplies out to the printed digit. */
export const faceAmount = (recorded: number, factor: number): number => {
  const r = BigInt(Math.round(shownAmount(recorded) * 1e6));
  const f = BigInt(Math.round(shownFactor(factor) * 1e9));
  const p = r * f;
  const half = BigInt(500_000_000);
  const q = (p < BigInt(0) ? -(-p + half) : p + half) / BigInt(1_000_000_000);
  return Number(q) / 1e6;
};
/** A factor as a receipt row prints it. */
export const factorText = (v: number) =>
  numberText(shownFactor(v), { minimumFractionDigits: 9, maximumFractionDigits: 9 });

/** An amount as a receipt row prints it. */
export const amountText = (v: number) => numberText(shownAmount(v), { maximumFractionDigits: 6 });
/** A price as a receipt row (or the asset popover beside it) prints it: up
 *  to six decimals, trailing zeros trimmed, at least the cents; below $1, six
 *  significant figures. */
export const priceText = (v: number) => {
  const p = shownPrice(v);
  if (p < 1) return "$" + numberText(p, { maximumSignificantDigits: 6 });
  return "$" + numberText(p, { minimumFractionDigits: 2, maximumFractionDigits: 6 });
};
