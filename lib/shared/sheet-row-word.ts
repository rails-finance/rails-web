// A balance sheet's event rows carry the event's word on the side the word
// names, and the side's verb by the change's sign on the other: a supply that
// also borrows reads "Supply" on Collateral and "Borrow" on Debt.

type Side = "collateral" | "debt";

/** Each side's verb, for a rise and a fall. */
export interface SideVerbs {
  collateral: { up: string; down: string };
  debt: { up: string; down: string };
}

/** The side an event's word names. Undefined where the word fits both sides
 *  (a liquidation). */
export function eventWordSide(eventType: string | undefined): Side | undefined {
  switch (eventType) {
    case "supply":
    case "mint":
    case "withdraw":
    case "redeem":
    case "transfer_in":
    case "transfer_out":
      return "collateral";
    case "borrow":
    case "repay":
      return "debt";
    default:
      return undefined;
  }
}

/** A row's word on `side`, whose change has `sign`. */
export function sheetRowWord(
  label: string,
  eventType: string | undefined,
  side: Side,
  sign: number,
  verbs: SideVerbs,
): string {
  const named = eventWordSide(eventType);
  return named && named !== side ? verbs[side][sign < 0 ? "down" : "up"] : label;
}
