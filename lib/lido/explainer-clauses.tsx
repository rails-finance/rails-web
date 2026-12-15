// The explanation of one Lido transfer on a wallet's history
// (components/protocol/lido/lido-transfer-card.tsx): what the transfer did,
// with the sender or recipient a transfer's head names, then why a share or ETH
// figure is missing where one is.

import type { LidoHistoryRow, LidoTransferKind } from "./history";

/** The first sentence, and the bullets under it. */
export function lidoTransferBullets(
  row: LidoHistoryRow,
  kind: LidoTransferKind,
  amount: string,
): { first: string; bullets: string[] } {
  const token = row.token === "steth" ? "stETH" : "wstETH";
  const first = {
    staked: `This wallet staked ether with Lido and was minted ${amount} stETH.`,
    wrapped: `This wallet wrapped stETH and was minted ${amount} wstETH.`,
    unwrapped: `This wallet unwrapped ${amount} wstETH, which was burned for stETH.`,
    received: `This wallet received ${amount} ${token} from the sender named above.`,
    sent: `This wallet sent ${amount} ${token} to the recipient named above.`,
    self: `This wallet sent ${amount} ${token} to itself, so its balance did not move.`,
  }[kind];
  const bullets = [
    row.token === "wsteth" ? "One wstETH is one stETH share." : null,
    row.shares == null ? "stETH did not log shares at this block, so no share figure is stated." : null,
    row.eth == null
      ? "No oracle report rates this transfer, so no ETH figure is stated."
      : "The ETH figure values the shares at the last oracle report at or before this block.",
  ].filter((b): b is string => b != null);
  return { first, bullets };
}
