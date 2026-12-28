// A Liquity V2 (or fork) deposit's rows as the shared timeline's events
// (components/shared/chain-truth-timeline.tsx). The event carries what the
// timeline reads (coordinates, kind, label); the card reads the row, which the
// page looks up by the event's id.

import { movedPart, type MovedAmount } from "@/lib/shared/moved-amount";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { explorerUrl, MAINNET_CHAIN_ID, type ChainId } from "@/lib/shared/chains";
import type { LiquityV2DepositEventRow } from "@/lib/sources/api/liquity-v2-sp";
import { spEventLabel } from "./sp-event-prose";

/** Rows the deposit page's first read brings, newest first. */
export const SP_FIRST_READ = 500;
/** The most rows one timeline read returns (the route's ceiling): a life up
 *  to it is read whole for the flows. */
export const SP_WHOLE_LIFE_READ = 5000;

/** `chainId`: the deployment's chain, for the transaction link (Basedollar's is Base). */
/** What a touch moved, for the exports. */
export const spMoved = (r: LiquityV2DepositEventRow<string>, stable: string, collateral: string): MovedAmount[] => [
  ...movedPart(stable, r.top_up_or_withdrawal, 18, r.top_up_or_withdrawal.startsWith("-") ? "withdrawn" : "deposited"),
  ...movedPart(collateral, r.coll_gain_claimed, 18, "claimed"),
  ...movedPart(stable, r.yield_gain_claimed, 18, "of yield claimed"),
  ...movedPart(stable, r.deposit_loss, 18, "used by liquidations since the event before"),
];

export function spTimelineEvent(
  r: LiquityV2DepositEventRow<string>,
  chainId: ChainId = MAINNET_CHAIN_ID,
): BaseActivityEvent {
  const label = spEventLabel(r);
  return {
    id: r.event_key,
    txHash: r.tx_hash,
    blockNumber: Number(r.block_number),
    timestamp: Number(r.block_timestamp),
    wallet: (r.tx_from ?? "").toLowerCase(),
    actionType: label.toLowerCase().replace(/\s+/g, "-"),
    actionLabel: label,
    flows: [],
    etherscanUrl: explorerUrl(chainId, "tx", r.tx_hash),
  };
}
