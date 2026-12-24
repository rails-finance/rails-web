// A figure's receipt: its value in every digit the reads hold, or its number
// to the places a double of its size holds, marked approximate.

import type { Provenance } from "../../components/shared/provenance";
import {
  addDecimal,
  type DecimalSum,
  decimalProduct,
  decimalSumText,
  DIFFERENCE_NOTE,
  formatExact,
  formatUnitsExact,
} from "../utils/format";
import { unitsHeld } from "./price-operand";

/** An integer's figure, scaled. */
export const integerDigits = (raw: bigint | string, decimals: number): DecimalSum => ({
  digits: formatUnitsExact(raw.toString(), decimals),
});

/** Decimal strings summed; undefined where one is missing or no plain decimal. */
export function digitsSum(amounts: readonly (string | null | undefined)[]): DecimalSum | undefined {
  let sum: DecimalSum = { digits: "0" };
  for (const a of amounts) {
    const next = a == null ? null : addDecimal(sum, a);
    if (next == null) return undefined;
    sum = next;
  }
  return sum;
}

/** A decimal string the other way; undefined for none. */
export const negated = (a: string | null | undefined): string | undefined =>
  a == null ? undefined : a.startsWith("-") ? a.slice(1) : `-${a}`;

/** The magnitude of a sum. */
export const digitsAbs = (sum: DecimalSum | undefined): DecimalSum | undefined =>
  sum && { ...sum, digits: sum.digits.replace(/^-/, "") };

/** The digits where they are `n`'s: a replay's figure can differ from its
 *  rows' (a balance cut at zero, a leg under the dust line). */
export const digitsOf = (n: number, sum: DecimalSum | undefined): DecimalSum | undefined =>
  sum && Math.abs(Number(sum.digits) - n) <= 1e-14 * Math.max(1, Math.abs(n)) ? sum : undefined;

/** `<Prov>`'s info and value for `n`, a figure the page worked out. `digits`:
 *  its digits where the reads give them; without them it is approximate.
 *  `places`: the token's decimals, past which a number has no digits. */
export function figureReceipt(
  info: Provenance,
  n: number,
  digits?: DecimalSum | null,
  places?: number,
): { info: Provenance; value: string } {
  const value = digits ? decimalSumText(digits) : formatExact(n, places);
  const held = digits ? digits.approx == null : n === 0 || (places != null && unitsHeld(n, places));
  return { info: held ? info : approximateReceipt(info), value };
}

/** `<Prov>`'s info and value for an amount × a price. Every digit where both
 *  are held. */
export const valueReceipt = (
  info: Provenance,
  usd: number,
  amount?: string | null,
  price?: string | null,
): { info: Provenance; value: string } =>
  readReceipt(info, usd, amount != null && price != null ? decimalProduct([amount, price]) : null);

/** `<Prov>`'s info and value for a dollar figure worked to the cent from the
 *  amounts and prices as its rows show them (lib/shared/shown-usd.ts): it can
 *  differ from the whole product by a cent, and a product under half a cent
 *  is 0 here, so it is approximate. */
export const centsReceipt = (info: Provenance, usd: number): { info: Provenance; value: string } => ({
  info: approximateReceipt(info),
  value: formatExact(usd, 2),
});

/** A receipt that says its figure's last digits are approximate. */
export const approximateReceipt = (info: Provenance): Provenance =>
  info.summary.includes(DIFFERENCE_NOTE) ? info : { ...info, summary: `${info.summary} ${DIFFERENCE_NOTE}` };

/** `<Prov>`'s info and value for `n`, a figure one read answers. `exact`: its
 *  digits (lib/shared/read-digits.ts), stated where they are `n`'s. `percent`: a fraction the page states in
 *  percent. */
export function readReceipt(
  info: Provenance,
  n: number,
  exact?: string | null,
  o: { percent?: boolean } = {},
): { info: Provenance; value: string } {
  const digits = exact != null && o.percent ? decimalProduct([exact, "100"]) : exact;
  const shown = o.percent ? n * 100 : n;
  return figureReceipt(info, shown, digitsOf(shown, digits != null ? { digits } : undefined));
}
