// How a closed Aave V3 account's balances left, where no withdrawal or
// liquidation took them: SparkLend's rule (lib/spark/ending.ts) over aTokens.
//
// Client-safe.

import { isWethGateway } from "@/lib/aave-v3/chain-truth-tower";
import { positionWords } from "@/lib/aave-v3/event-templates";
import { isLiquidationFee } from "@/lib/aave-v3/liquidation-fee";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { newestActivityFolder } from "@/lib/shared/timeline-folder-reductions";
import { isAaveV3Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** The line for a closed account whose last row sent aTokens to another
 *  account, or whose whole history has no Pool transaction. A transfer to a
 *  WETH gateway is a withdrawal as ETH, and a liquidation's fee transfer is the
 *  liquidation's. */
export function aaveV3EndedByTransfer(
  events: readonly BaseActivityEvent[],
  /** Every folder the index served. */
  folders: readonly ServedFolder[] | null,
  /** `events` and `folders` are the whole history. */
  whole: boolean,
): string | null {
  const rows = events.filter(isAaveV3Event);
  const sent = (e: (typeof rows)[number]) =>
    e.context.data.eventType === "transfer_out" &&
    !isWethGateway(e.context.data.counterparty) &&
    !isLiquidationFee(
      e.context.data,
      rows.filter((r) => r.txHash === e.txHash),
    );
  const moved = (e: (typeof rows)[number]) => e.context.data.eventType === "transfer_in" || sent(e);
  const last = rows[rows.length - 1];
  const folder = newestActivityFolder(rows, folders);
  const out = folder
    ? folder.kind === "transfer" && folder.legs.length > 0 && folder.legs.every((l) => l.verb.toLowerCase() === "sent")
    : last != null && sent(last);
  if (!out) return null;
  return whole && rows.every(moved) && (folders ?? []).every((f) => f.kind === "transfer")
    ? positionWords("ended_transfers")
    : positionWords("ended_transfer_out");
}
