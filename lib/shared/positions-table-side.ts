// What a positions table says of one side of a row, for its two forms: the
// table (components/shared/positions-table.tsx) and the phone's
// (components/shared/positions-table-phone.tsx).

import type {
  HeldAsset,
  PositionsTableAlone,
  PositionsTableSide,
  PositionsTableStatus,
} from "@/components/shared/positions-table";
import { featureOn } from "@/lib/shared/feature-off";
import { formatTinyNonZero, TINY_AMOUNT_FLOOR } from "@/lib/utils/format";

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 4 });
const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumSignificantDigits: 3,
});

/** "19.65K", or "—" where the amount did not load. */
export const amountText = (amount: number | null): string =>
  amount == null ? "—" : amount > 0 && amount < TINY_AMOUNT_FLOOR ? formatTinyNonZero(amount) : compact.format(amount);

/** "19.65K USDC", or "— USDC" where the amount did not load. */
export const heldText = ({ amount, symbol }: HeldAsset): string => `${amountText(amount)} ${symbol}`;

/** A stored dollar value: under a dollar "<$1", and "—" where the holding has no price. */
export const usdText = (n: number | null | undefined): string => {
  if (n == null) return "—";
  return n < 1 ? "<$1" : `≈\u00a0${usdCompact.format(n)}`;
};

/** The words where a peak has none of its side's (`peak.title`). */
export const PEAK_TITLE = "The highest balance this position recorded in each asset.";

/** What the row shows on a side: the holding now, or an ended position's peaks. */
export const heldOn = <T>(side: PositionsTableSide<T>, row: T, ended: boolean): HeldAsset[] =>
  ended ? (featureOn(side.peak)?.held(row) ?? []) : side.held(row);

export function readSide<T>(
  side: PositionsTableSide<T>,
  row: T,
  {
    status,
    lone,
    recorded,
  }: {
    status: PositionsTableStatus;
    /** What a row that holds this alone draws in the side's place. */
    lone: PositionsTableAlone | null;
    /** The row records a peak on one of its sides. */
    recorded: boolean;
  },
) {
  const { ended } = status;
  const peak = featureOn(side.peak);
  const stated = featureOn(side.value);
  const valued = stated?.carried?.(row) === false ? undefined : stated;
  const usd = valued?.of(row);
  const held = lone ? [lone.held] : heldOn(side, row, ended);
  const missing = typeof valued?.missing === "function" ? valued.missing(row) : valued?.missing;
  return {
    held,
    label: (ended && peak?.label) || side.label,
    peakTitle: peak?.title ?? PEAK_TITLE,
    // Why an empty side of a row that is not open and read is a dash. A position
    // held something once, so one with no peak on either side has none recorded.
    noFigure: ended
      ? (status.peaksLeftOut ??
        (!recorded || !peak
          ? "An ended position's highest amounts are not recorded here."
          : peak.held(row)
            ? "There was none."
            : "Not recorded here."))
      : status.unread
        ? "Not loaded."
        : undefined,
    /** Undefined where the side states no dollars. */
    valued,
    usd,
    usdTitle:
      usd === undefined
        ? "Not loaded."
        : usd === null
          ? missing
          : typeof valued?.title === "function"
            ? valued.title(row)
            : valued?.title,
    old: (!ended && !lone && usd != null && valued?.old?.(row)) || null,
    /** What an open position's amounts leave out, or when they are from. */
    short: (!ended && !lone && held.length > 0 && side.leavesOut?.(row)) || null,
  };
}
