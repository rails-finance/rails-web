// The overview's sentences on a position's liquidations
// (components/shared/first-view/card-extras.tsx `liquidationNote`).

/** `n` is how many times the position was liquidated in all; null where that is
 *  not known. */
export const LIQUIDATION_WORDS = {
  endedBorrowing: (date: string, n: number | null) =>
    `Its borrowing ended in a liquidation on ${date}${n != null && n > 1 ? `, the last of ${n.toLocaleString("en-US")}` : ""}.`,
  liquidatedOn: (date: string, n: number | null) =>
    n == null
      ? `It was last liquidated on ${date}.`
      : n === 1
        ? `It has been liquidated once, on ${date}.`
        : `It has been liquidated ${n.toLocaleString("en-US")} times, last on ${date}.`,
  liquidatedTimes: (n: number) =>
    n === 1 ? "It has been liquidated once." : `It has been liquidated ${n.toLocaleString("en-US")} times.`,
  liquidatedBefore: (date: string) => `It was liquidated on ${date}, before it last started from nothing.`,
} as const;

export type LiquidationWords = typeof LIQUIDATION_WORDS;
