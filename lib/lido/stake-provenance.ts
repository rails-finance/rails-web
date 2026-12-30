// The receipts of what a Lido wallet held after a transfer and what its stake
// has earned (lib/lido/stake-after.ts).

import type { Provenance, ProvInput } from "@/components/shared/provenance";
import { weiExact, type LidoHistoryRow } from "./history";
import { LIDO_STAKE_NOTES as STAKE, LIDO_TRANSFER_NOTES as T } from "./receipt-notes";
import type { StakeAt } from "./stake-after";
import { STETH, type LidoStakeRead } from "./types";

const n = (v: number) => v.toLocaleString("en-US");
const contract = { name: "Lido stETH", address: STETH };
const VIA = "rails-server · Rails's index of Ethereum (Sieve) and eth_call at the page's block";
const input = (label: string, value: string, kind: ProvInput["kind"] = "chain-derived"): ProvInput => ({
  label,
  value,
  kind,
});

const reportInputs = (row: LidoHistoryRow): ProvInput[] =>
  row.postTotalPooledEther && row.postTotalShares
    ? [
        input("postTotalPooledEther", row.postTotalPooledEther, "chain"),
        input("postTotalShares", row.postTotalShares, "chain"),
      ]
    : [];

/** The stake in ETH before or after a transaction; "last", after `row` on the
 *  sheet of the transaction that came next. */
export const stakeAtProv = (when: "before" | "after" | "last", at: StakeAt, row: LidoHistoryRow): Provenance => ({
  kind: "chain-derived",
  words: { before: T.stakeBefore, after: T.stakeAfter, last: T.stakeLast }[when],
  pclass: "indexed",
  source: { block: row.block, txHash: row.txHash },
  contract,
  via: VIA,
  summary: `Stake ${when === "last" ? "after the transaction before this one" : `${when} this transaction`}. The wallet's shares, from their read at block ${n(at.from.block)} and its transfers, at Lido's last oracle report by block ${n(row.block)}.`,
  formula: "shares × postTotalPooledEther ÷ postTotalShares, rounded down",
  inputs: [input(when === "last" ? "shares then" : `shares ${when}`, at.shares.toString()), ...reportInputs(row)],
});

/** The shares that came in less those that left, between the read and the row. */
const netSince = (at: StakeAt, row: LidoHistoryRow): bigint => {
  const read = BigInt(at.from.stethShares) + BigInt(at.from.wstethBalance);
  return at.from.block >= row.block ? read - at.shares : at.shares - read;
};

export const sharesAtProv = (at: StakeAt, row: LidoHistoryRow): Provenance => ({
  kind: "chain-derived",
  words: T.sharesAfter,
  pclass: "indexed",
  source: { block: row.block, txHash: row.txHash },
  contract,
  via: VIA,
  summary: `Shares held after this transaction. The stETH shares and wstETH read at block ${n(at.from.block)}, and the wallet's transfers between it and block ${n(row.block)}.`,
  formula:
    at.from.block >= row.block
      ? "(sharesOf + wstETH.balanceOf) at the read − net shares in since this transaction"
      : "(sharesOf + wstETH.balanceOf) at the read + net shares in by this transaction",
  inputs: [
    input("sharesOf at the read", at.from.stethShares, "chain"),
    input("wstETH.balanceOf at the read", at.from.wstethBalance, "chain"),
    input(
      at.from.block >= row.block ? "net shares in since this transaction" : "net shares in by this transaction",
      netSince(at, row).toString(),
    ),
    input("shares after", at.shares.toString()),
  ],
});

export const rowRateProv = (row: LidoHistoryRow): Provenance => ({
  kind: "chain-derived",
  words: T.rate,
  pclass: "emitted",
  source: { block: row.block, txHash: row.txHash },
  contract,
  via: VIA,
  summary: `Share rate. The ETH one stETH share was worth at the last oracle report by block ${n(row.block)}.`,
  formula: "postTotalPooledEther ÷ postTotalShares",
  inputs: reportInputs(row),
});

/** What the shares held between two transfers grew by. */
export const rewardsProv = (
  wei: bigint,
  before: bigint,
  last: bigint,
  row: LidoHistoryRow,
  from: number,
): Provenance => ({
  kind: "derived",
  words: T.rewards,
  pclass: "indexed",
  source: { block: row.block },
  contract,
  via: VIA,
  summary: `Rewards since the last event. The stake just before this transaction less the stake after the one at block ${n(from)}.`,
  formula: "stake before − stake after the last event",
  inputs: [
    input("stake before, ETH", weiExact(before.toString())),
    input("stake after the last event, ETH", weiExact(last.toString())),
    input("rewards, ETH", weiExact(wei.toString()), "derived"),
  ],
});

export const lifetimeEarnedProv = (
  l: { in: bigint; out: bigint; earned: bigint; asOf: number | null },
  r: LidoStakeRead,
  last: LidoHistoryRow,
): Provenance => ({
  kind: "derived",
  words: l.asOf ? STAKE.earnedLifeThen : STAKE.earnedLife,
  pclass: "indexed",
  source: { block: l.asOf ? last.block : r.head.block },
  contract,
  via: VIA,
  summary: `Earned so far. The stake at block ${n(l.asOf ? last.block : r.head.block)} and every transfer out, less every transfer in, each in ETH at the share rate when it moved.`,
  formula: `${l.asOf ? "stake after the last transfer" : "stake now"} + ETH out − ETH in`,
  inputs: [
    l.asOf
      ? input("stake after the last transfer, ETH", weiExact((l.earned - l.out + l.in).toString()))
      : input("getPooledEthByShares(total shares)", r.now.totalEth, "chain"),
    input("ETH out", weiExact(l.out.toString())),
    input("ETH in", weiExact(l.in.toString())),
    input("earned, ETH", weiExact(l.earned.toString()), "derived"),
  ],
});
