// A router event's verb and its id. Server-safe: the event page's metadata
// reads them.

import { KIND_LABEL } from "./format";
import type { PendleTimelineRow } from "./types";

/** The event's verb: a zero-price-impact add (the KeepYt events) names the YT it keeps. */
export function eventLabel(row: Pick<PendleTimelineRow, "kind" | "event">): string {
  return /KeepYt$/.test(row.event) ? "Add liquidity, keep YT" : KIND_LABEL[row.kind];
}

export const eventId = (row: Pick<PendleTimelineRow, "txHash" | "logIndex">) => `${row.txHash}-${row.logIndex}`;
