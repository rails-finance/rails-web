// The position as the live read has it: the index settles open positions on a
// timer, so a position emptied or funded again since its last pass takes its
// status from the vault. Also why the index's row states no amount. Client-safe.

import { formatDate } from "@/lib/date";
import type { FluidPositionChainResponse } from "@/lib/api/fetch-fluid-position";
import type { FluidPositionView } from "@/components/protocol/fluid/fluid-position-card";

export function fluidLiveView(v: FluidPositionView, chain: FluidPositionChainResponse | null): FluidPositionView {
  if (!chain || !chain.found || chain.chainStale) return v;
  // The index has read a later block.
  if (v.settled?.updatedBlock != null && v.settled.updatedBlock > chain.blockNumber) return v;
  const status = chain.isEmpty ? "closed" : "open";
  return status === v.status ? v : { ...v, status };
}

/** Why an amount no read has reached since the last event is "—", as
 *  `AmountUnread` and a table row's tip say it. */
export const fluidNotReadSince = (v: { unread?: boolean; lastActivityAt: number | null }): string | undefined =>
  v.unread
    ? `Not read since the position's last transaction${v.lastActivityAt != null ? ` on ${formatDate(v.lastActivityAt)}` : ""}. The amount shows once the vault's next read is in.`
    : undefined;
