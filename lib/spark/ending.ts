// What a closed SparkLend account's page says of its peaks, and of how its
// balances left where no withdrawal or liquidation took them. The words are
// content/spark/event-prose.yaml's `position_words`.
//
// Client-safe.

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isSparkEvent } from "@/lib/shared/types/event-shape";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { newestActivityFolder } from "@/lib/shared/timeline-folder-reductions";
import { positionText, SPARK_WORDS } from "@/lib/spark/event-templates";
import { isGatewayWithdrawal, isSparkLiquidationFee } from "@/lib/spark/liquidation-fee";

/** The tip on "Peak supplied" and "Peak debt" over a side of `count` reserves;
 *  `reopened`: they count from the account's last opening. */
export const sparkPeakTip = (count: number, reopened: boolean): string =>
  reopened
    ? count > 1
      ? positionText("peak_several_since")
      : positionText("peak_one_since")
    : count > 1
      ? positionText("peak_several")
      : positionText("peak_one");

/** The line for a closed account whose balances no withdrawal took: its last row sent
 *  spTokens to another account, or no Pool transaction stands in its whole
 *  history. A transfer to the WETH gateway is the owner's withdrawal as ETH,
 *  and a liquidation's fee transfer is the liquidation's. */
export function sparkEndedByTransfer(
  events: readonly BaseActivityEvent[],
  /** Every folder the index served. */
  folders: readonly ServedFolder[] | null,
  /** `events` and `folders` are the whole history. */
  whole: boolean,
): string | null {
  const rows = events.filter(isSparkEvent);
  const sent = (e: (typeof rows)[number]) =>
    e.context.data.eventType === "transfer_out" &&
    !isGatewayWithdrawal(e.context.data) &&
    !isSparkLiquidationFee(
      e.context.data,
      rows.filter((r) => r.txHash === e.txHash),
    );
  const moved = (e: (typeof rows)[number]) => e.context.data.eventType === "transfer_in" || sent(e);
  const last = rows[rows.length - 1];
  const folder = newestActivityFolder(rows, folders);
  const out = folder
    ? folder.kind === "transfer" && folder.legs.length > 0 && folder.legs.every((l) => l.verb === SPARK_WORDS.verb_sent)
    : last != null && sent(last);
  if (!out) return null;
  return whole && rows.every(moved) && (folders ?? []).every((f) => f.kind === "transfer")
    ? positionText("ended_transfers")
    : positionText("ended_transfer_out");
}
