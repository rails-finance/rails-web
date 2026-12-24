// A token amount in dollars: the whole product where both integers were read,
// else the product of the amount and price as the receipt's rows show them, to
// the cent, which its receipt marks approximate.

import type { Provenance } from "../../components/shared/provenance";
import { decimalProduct } from "../utils/format";
import { centsReceipt, digitsOf, readReceipt } from "./figure-receipt";
import { shownUsd } from "./shown-usd";

/** The digits of an amount and of its price, where the reads give them. */
export interface AmountDigits {
  amount?: string | null;
  price?: string | null;
}

/** The product's digits; null where either is missing or is not the number's.
 *  No tokens are worth 0. */
export function productDigits(amount: number, price: number, d?: AmountDigits): string | null {
  if (amount === 0) return "0";
  const digits = d?.amount != null && d.price != null ? decimalProduct([d.amount, d.price]) : null;
  return digits != null && digitsOf(amount * price, { digits }) ? digits : null;
}

export function tokenUsd(amount: number, price: number, d?: AmountDigits): number {
  const digits = productDigits(amount, price, d);
  return digits != null ? Number(digits) : shownUsd(amount, price);
}

/** `<Prov>`'s info and value for a dollar figure of `tokenUsd`'s, or a sum of them. */
export const dollarReceipt = (
  info: Provenance,
  usd: number,
  digits?: string | null,
): { info: Provenance; value: string } => (digits != null ? readReceipt(info, usd, digits) : centsReceipt(info, usd));

/** How the face shows a figure its receipt states in full. */
export const WHOLE_FACE_NOTE = "Shown compact, with the cents on hover.";
