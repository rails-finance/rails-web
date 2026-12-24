// A price as a receipt's operand. Its digits come from the read's string where
// the row carries one. A price in hand as a double alone states the digits it
// prints, marked approximate: the read may hold more.

import { formatExact, formatExactFromString } from "../utils/format";

const APPROXIMATE = "last digits approximate";

/** Whether 15 significant digits, which a double always holds, state all of `n`'s. */
export const doubleHolds = (n: number): boolean =>
  String(Math.abs(n)).split("e")[0].replace(".", "").replace(/^0+/, "").replace(/0+$/, "").length <= 15;

/** `exact` is one event's price, so it stands only for that price: the latest
 *  block's, or an event before's, states the digits of its double. */
const isSame = (exact: string, price: number): boolean => Math.abs(Number(exact) - price) <= 1e-14 * Math.abs(price);

/** The price's digits as a receipt keys them. */
export const priceDigits = (price: number, exact?: string | null): string =>
  exact != null && isSame(exact, price) ? formatExactFromString(exact, price) : formatExact(price);

/** Whether a figure worked from amounts of `places` decimals rounds to its whole
 *  number of their smallest units: a quarter of what a double could still
 *  round once, the rest left for a sum's roundings. */
export const unitsHeld = (n: number, places: number): boolean => Math.abs(n) * 10 ** places < 2 ** 50;

/** A receipt operand's value and note for `price`, with its unit after it or
 *  a "$" before it. Without `exact` it is approximate however few digits it
 *  prints. */
export function priceOperand(
  price: number,
  exact?: string | null,
  o: { note?: string; unit?: string; before?: "$" } = {},
): { value: string; note?: string } {
  const held = price === 0 || (exact != null && isSame(exact, price));
  const note = [o.note, held ? null : APPROXIMATE].filter(Boolean).join("; ");
  return {
    value: `${o.before ?? ""}${priceDigits(price, exact)}${o.unit ? ` ${o.unit}` : ""}`,
    ...(note ? { note } : {}),
  };
}
