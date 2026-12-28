// The name of each kind of Uniswap position event, for the timeline's filters.
// It imports types alone, so the filters load none of the position's arithmetic.

import type { UniEventKind } from "./position-events";

export const UNI_KIND_LABEL: Record<UniEventKind, string> = {
  increase: "Add liquidity",
  decrease: "Remove liquidity",
  collect: "Collect",
};
