// The words every positions table shares (components/shared/positions-table.tsx):
// the lifecycle statuses, and the tips on a dollar value the server stores.

import type { DotTone } from "@/components/shared/status-dot";
import { formatDate } from "@/lib/date";
import { readTimeText } from "@/lib/shared/position-read";
import type { StoredValues } from "@/lib/shared/stored-listing";

/** `ended`: the position holds nothing now, so its row shows its peaks. */
export const POSITION_STATUS = {
  open: { word: "Open", tone: "open", ended: false },
  closed: { word: "Closed", tone: "muted", ended: true },
  liquidated: { word: "Liquidated", tone: "danger", ended: true },
  dormant: { word: "Dormant", tone: "muted", ended: false },
  redeemed: { word: "Redeemed", tone: "caution", ended: true },
  denied: { word: "Denied", tone: "muted", ended: true },
  unsettled: { word: "Unsettled", tone: "caution", ended: false },
  unread: { word: "Not loaded", tone: "muted", ended: false, unread: true },
} as const satisfies Record<string, { word: string; tone: DotTone; ended: boolean; unread?: boolean }>;

/** A page of the table: about the height of 20 cards. */
export const POSITIONS_TABLE_ROWS = 50;
export const tablePage = (page: number) => ({
  limit: POSITIONS_TABLE_ROWS,
  offset: (page - 1) * POSITIONS_TABLE_ROWS,
});

/** The opt-outs most families share, each read by `check:standard`. */
export const NO_MEASURE = {
  none: "The two sides and the status say what this listing states.",
  standard: "S23",
} as const;
export const NO_REDEMPTIONS = {
  none: "The rows count no redemption against a position.",
  standard: "S23",
} as const;
export const NO_LATER_EVENT = {
  none: "The listing's route returns no event later than the rows it serves.",
  standard: "S3",
} as const;

/** The column's count of distinct transactions, with what it leaves out. */
export const transactionCount = <T>(of: (row: T) => number | null | undefined, tip?: string) => ({
  label: "Transactions",
  tip,
  of,
});
export const NO_LIQUIDATIONS = "Liquidations are not counted.";
export const REDEMPTIONS_APART = "Redemptions are counted in their own column.";
export const NO_REDEMPTIONS_OR_LIQUIDATIONS = "Redemptions and liquidations are not counted.";

export const STORED_VALUE_WORDS = {
  title: "Valued when this listing last refreshed.",
  missing: "No price when this listing last refreshed.",
} as const;

/** A side's dollars on a row whose route sends stored values. */
export const storedValue = (side: "supplyUsd" | "debtUsd") => ({
  of: (r: { stored?: StoredValues }) => r.stored?.[side],
  title: (r: { stored?: StoredValues }) => {
    const { refreshedAt, asOfBlock } = r.stored ?? {};
    if (refreshedAt) return `Valued when this listing last refreshed, ${readTimeText(Date.parse(refreshedAt) / 1000)}.`;
    return asOfBlock == null
      ? STORED_VALUE_WORDS.title
      : `Valued when this listing last refreshed, with every event to block ${asOfBlock.toLocaleString("en-US")}.`;
  },
  missing: STORED_VALUE_WORDS.missing,
});

/** What an amount's tip adds: the block its interest runs to, or the event a
 *  debt was last stated at. */
export const interestTo = (block: number | null | undefined): string | undefined =>
  block == null ? undefined : `With interest to block ${block.toLocaleString("en-US")}.`;
export const AT_LAST_DEBT_EVENT = "As of its last debt event, before interest since.";

/** The tag on a position the searched wallet held and sent on. The row names
 *  the wallet it went to. */
export const passedOn = (movedAt: number | null): { word: string; tip: string } => ({
  word: "Passed on",
  tip:
    movedAt == null
      ? "The searched wallet held this position, then sent it to the wallet shown."
      : `The searched wallet held this position until ${formatDate(movedAt)}, then sent it to the wallet shown.`,
});
