// The receipts of what a Lido wallet held after a transfer and what its stake
// has earned (lib/lido/stake-after.ts).

import type { Provenance, ProvInput } from "@/components/shared/provenance";
import { weiExact, type LidoHistoryRow } from "./history";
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

/** The stake in ETH before or after a transaction. */
export const stakeAtProv = (
  when: "before" | "after",
  at: StakeAt,
  row: LidoHistoryRow,
  r: LidoStakeRead,
): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  source: { block: row.block, txHash: row.txHash },
  contract,
  via: VIA,
  summary: `Stake ${when} this transaction. The wallet's shares at block ${n(row.block)}, worked back from the ${n(r.head.block)} read through each transfer since, at the share rate of the last oracle report by then.`,
  formula: "shares × postTotalPooledEther ÷ postTotalShares, rounded down",
  inputs: [input(`shares ${when}`, at.shares.toString()), ...reportInputs(row)],
});

export const sharesAtProv = (at: StakeAt, row: LidoHistoryRow, r: LidoStakeRead): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  source: { block: row.block, txHash: row.txHash },
  contract,
  via: VIA,
  summary: `Shares held after this transaction. The stETH shares and wstETH the wallet holds at block ${n(r.head.block)}, less every transfer since block ${n(row.block)}.`,
  formula: "(sharesOf + wstETH.balanceOf) at the head − shares in since + shares out since",
  inputs: [
    input("sharesOf at the head", r.now.stethShares, "chain"),
    input("wstETH.balanceOf at the head", r.now.wstethBalance, "chain"),
    input("shares after", at.shares.toString()),
  ],
});

export const rowRateProv = (row: LidoHistoryRow): Provenance => ({
  kind: "chain-derived",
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

export const lifetimeEarnedProv = (l: { in: bigint; out: bigint; earned: bigint }, r: LidoStakeRead): Provenance => ({
  kind: "derived",
  pclass: "indexed",
  source: { block: r.head.block },
  contract,
  via: VIA,
  summary: `Earned so far. The stake at block ${n(r.head.block)} and every transfer out, less every transfer in, each in ETH at the share rate when it moved. Wrapping and unwrapping move nothing.`,
  formula: "stake now + ETH out − ETH in",
  inputs: [
    input("getPooledEthByShares(total shares)", r.now.totalEth, "chain"),
    input("ETH out", weiExact(l.out.toString())),
    input("ETH in", weiExact(l.in.toString())),
    input("earned, ETH", weiExact(l.earned.toString()), "derived"),
  ],
});
