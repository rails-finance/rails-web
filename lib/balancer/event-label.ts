// A Balancer V3 event's verb. Server-safe: the event page's metadata and the
// timeline's filters read it.

import type { BalEventKind } from "./position-events";

export const BAL_KIND_LABEL: Record<BalEventKind, string> = {
  add: "Add liquidity",
  remove: "Remove liquidity",
  received: "Received",
  sent: "Sent",
  staked: "Staked",
  unstaked: "Unstaked",
  minted: "BPT minted",
  burned: "BPT burned",
  self: "Transferred to self",
};
