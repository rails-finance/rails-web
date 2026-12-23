// The words every positions table shares (components/shared/positions-table.tsx):
// the lifecycle statuses, and the tips on a dollar value the server stores.

import type { DotTone } from "@/components/shared/status-dot";
import { formatDate } from "@/lib/date";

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

/** The opt-outs most families share, each read by `check:standard`. */
export const NO_MEASURE = {
  none: "The two sides and the status say what this listing states.",
  standard: "S23",
} as const;
export const NO_LATER_EVENT = {
  none: "The listing's route returns no event later than the rows it serves.",
  standard: "S3",
} as const;

export const STORED_VALUE_WORDS = {
  title: "Valued when this listing last refreshed.",
  missing: "No price when this listing last refreshed.",
} as const;

/** The tag on a position the searched wallet held and sent on. The row names
 *  the wallet it went to. */
export const passedOn = (movedAt: number | null): { word: string; tip: string } => ({
  word: "Passed on",
  tip:
    movedAt == null
      ? "The searched wallet held this position, then sent it to the wallet shown."
      : `The searched wallet held this position until ${formatDate(movedAt)}, then sent it to the wallet shown.`,
});
