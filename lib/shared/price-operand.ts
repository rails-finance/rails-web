// A price as a receipt's operand. Its digits come from the read's string where
// the row carries one. A price in hand as a double alone states 15 digits, and
// says so where it needs more.

import { formatExact, formatExactFromString } from "@/lib/utils/format";

const APPROXIMATE = "last digits approximate";

/** The significant digits a double prints with. */
const digitsOf = (n: number): number =>
  String(Math.abs(n)).split("e")[0].replace(".", "").replace(/^0+/, "").replace(/0+$/, "").length;

/** `exact` is the event's own price, so it stands only for that price: another
 *  one (the latest block's, an event before) states its own digits. */
const isSame = (exact: string, price: number): boolean => Math.abs(Number(exact) - price) <= 1e-14 * Math.abs(price);

/** The price's digits as a receipt keys them. */
export const priceDigits = (price: number, exact?: string | null): string =>
  exact != null && isSame(exact, price) ? formatExactFromString(exact, price) : formatExact(price);

/** A receipt operand's value and note for `price`, with its unit after it. */
export function priceOperand(
  price: number,
  exact?: string | null,
  o: { note?: string; unit?: string } = {},
): { value: string; note?: string } {
  const held = (exact != null && isSame(exact, price)) || digitsOf(price) <= 15;
  const note = [o.note, held ? null : APPROXIMATE].filter(Boolean).join("; ");
  return {
    value: `${priceDigits(price, exact)}${o.unit ? ` ${o.unit}` : ""}`,
    ...(note ? { note } : {}),
  };
}
