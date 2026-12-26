// The explanation of one Lido transfer on a wallet's history
// (components/protocol/lido/lido-transfer-card.tsx): what the transfer did,
// with the sender or recipient of a plain one, then why a share or ETH
// figure is missing where one is, and how the ETH figure was reached.
//
// Pure: scripts/test/lido-history.render.mjs reads it, through lido-history.tree.tsx.

import { ethIsLoggedAmount, type LidoHistoryRow, type LidoTransferKind } from "./history";

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The first sentence, and the bullets under it. */
export function lidoTransferBullets(
  row: LidoHistoryRow,
  kind: LidoTransferKind,
  amount: string,
): { first: string; bullets: string[] } {
  const token = row.token === "steth" ? "stETH" : "wstETH";
  const steth = row.token === "steth";
  const other = short(row.counterparty.toLowerCase());
  const first = {
    staked: `This wallet staked ether with Lido and was minted ${amount} stETH.`,
    wrapped: steth
      ? `This wallet sent ${amount} stETH to the wstETH contract to wrap it.`
      : `This wallet wrapped stETH into ${amount} wstETH.`,
    "staked-wrapped": `This wallet sent ether to the wstETH contract, which staked it with Lido and minted ${amount} wstETH.`,
    unwrapped: steth
      ? `This wallet received ${amount} stETH from the wstETH contract for wstETH it unwrapped.`
      : `This wallet unwrapped ${amount} wstETH, which was burned for stETH.`,
    queued: `This wallet sent ${amount} ${token} to Lido's withdrawal queue in a withdrawal request.`,
    received: `This wallet received ${amount} ${token} from the sender ${other}.`,
    sent: `This wallet sent ${amount} ${token} to the recipient ${other}.`,
    self: `This wallet transferred ${amount} ${token} to itself.`,
  }[kind];
  const bullets = [
    steth ? null : "One wstETH is one stETH share.",
    row.shares == null ? "stETH logged no shares at this block, so there is no share figure." : null,
    ethIsLoggedAmount(row)
      ? "The ETH figure is the logged stETH amount, valued one-for-one in ETH."
      : row.eth == null
        ? "No oracle report rates this transfer, so no ETH figure is stated."
        : "The ETH figure values the shares at the last oracle report at or before this block.",
  ].filter((b): b is string => b != null);
  return { first, bullets };
}
