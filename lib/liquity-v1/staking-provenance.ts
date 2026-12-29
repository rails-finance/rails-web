// Receipts for the Liquity V1 LQTY stake page: LQTYStaking's getters at head
// (the chain lane), the index's sums over a stake's touches (rails-server mig
// 502), and one touch's fields from its logs.

import type { Provenance, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import { LIQUITY_V1_ADDRESSES } from "./asset-catalog";
import { V1_STAKE_NOTES as NOTES } from "./receipt-notes";

const VIA = "GET /api/chain/liquity-v1/staking";
const INDEX_VIA = "GET /api/liquity-v1/staking/timeline";
const WALLET_VIA = "GET /api/chain/wallet/<address>";

const STAKING = { name: "Liquity V1 LQTYStaking", address: LIQUITY_V1_ADDRESSES.LQTY_STAKING };

const ask = (method: string): ProvVerify => ({
  kind: "recompute",
  text: `To check: ask any Ethereum archive node for ${method} at the stamped block.`,
});

const GETTER: Record<"stake" | "lusdGain" | "ethGain", { method: string; words: ReceiptNote; summary: string }> = {
  stake: {
    method: "stakes(staker)",
    words: NOTES.now,
    summary:
      "Stake — LQTYStaking's stakes(staker) at the latest block: the LQTY the staker has staked and not unstaked.",
  },
  lusdGain: {
    method: "getPendingLUSDGain(staker)",
    words: NOTES.lusdToClaim,
    summary:
      "LUSD pending — LQTYStaking's getPendingLUSDGain(staker) at the latest block: the stake's share of the borrowing fees paid in since its last event. The next event pays it out.",
  },
  ethGain: {
    method: "getPendingETHGain(staker)",
    words: NOTES.ethToClaim,
    summary:
      "ETH pending — LQTYStaking's getPendingETHGain(staker) at the latest block: the stake's share of the redemption fees paid in since its last event. The next event pays it out.",
  },
};

/** An LQTYStaking getter at head. `wallet`: read by the wallet page's route
 *  at that block. */
export function stLiveProv(what: keyof typeof GETTER, wallet?: { block: number }): Provenance {
  const g = GETTER[what];
  return {
    kind: "chain",
    pclass: "state",
    verify: ask(g.method),
    words: g.words,
    summary: g.summary,
    contract: STAKING,
    via: wallet
      ? `${WALLET_VIA} · ${g.method} @ block ${wallet.block.toLocaleString("en-US")}`
      : `${VIA} · ${g.method} @ head`,
  };
}

/** The stake's share of all LQTY staked: the two getters and the division. */
export function stShareProv(stake: string, total: string, block: number): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: NOTES.share,
    verify: ask("stakes(staker) and totalLQTYStaked()"),
    summary: "Share of the staked LQTY — the stake over all the LQTY staked, both at the stamped block.",
    contract: STAKING,
    source: { block },
    formula: "stakes(staker) ÷ totalLQTYStaked()",
    inputs: [
      { label: "Stake, stakes(staker), LQTY", value: stake, kind: "chain", pclass: "state" },
      { label: "All stakes, totalLQTYStaked(), LQTY", value: total, kind: "chain", pclass: "state" },
    ],
    via: `${VIA} · stakes(staker) ÷ totalLQTYStaked() @ head`,
  };
}

const SUM = {
  staked: "LQTY put in — the sum of every event's stake increase: its StakeChanged less the stake before it.",
  unstaked: "LQTY unstaked — the sum of every event's stake decrease: the stake before it less its StakeChanged.",
  stake:
    "Stake at the last event — the _newStake of the stake's last StakeChanged: LQTYStaking's stakes(staker) since.",
  lusdGain: "LUSD paid at events — the sum of every StakingGainsWithdrawn's LUSDGain.",
  ethGain: "ETH paid at events — the sum of every StakingGainsWithdrawn's ETHGain.",
} as const;

const SUM_NOTE: Record<keyof typeof SUM, ReceiptNote> = {
  staked: NOTES.staked,
  unstaked: NOTES.unstaked,
  stake: NOTES.recorded,
  lusdGain: NOTES.lusdPaid,
  ethGain: NOTES.ethPaid,
};

/** An index sum: the stake page reads it from the timeline route, a listing
 *  row from the listing route. */
export function stSumProv(what: keyof typeof SUM, surface: "detail" | "listing" = "detail"): Provenance {
  return {
    kind: "derived",
    pclass: "indexed",
    words: SUM_NOTE[what],
    summary: SUM[what],
    contract: STAKING,
    via: surface === "detail" ? `${INDEX_VIA} · position` : "GET /api/liquity-v1/staking?wallet=… · row",
  };
}

/** An open stake's fees over its life: what its events paid and what has come in
 *  since the last one, from LQTYStaking's getters at the latest block. */
export function stLifetimeNowProv(what: "lusdGain" | "ethGain", recorded: string, since: string): Provenance {
  const { method } = GETTER[what];
  return {
    kind: "chain-derived",
    pclass: "state",
    words: what === "lusdGain" ? NOTES.lusdEarned : NOTES.ethEarned,
    verify: ask(method),
    summary: `${what === "lusdGain" ? "LUSD" : "ETH"} fees earned — the sum the stake's events paid, plus LQTYStaking's ${method} at the latest block.`,
    contract: STAKING,
    formula: "paid at events + since the last event",
    inputs: [
      { label: "paid at events", value: recorded, kind: "derived", pclass: "indexed" },
      { label: `since the last event, ${method}`, value: since, kind: "chain", pclass: "state" },
    ],
    via: `${INDEX_VIA} and ${VIA} @ head`,
  };
}

/** One touch's field, from its logs. */
export function stTouchProv(
  summary: string,
  words: ReceiptNote | undefined,
  txHash: string,
  block: string,
): Provenance {
  return {
    kind: "chain",
    pclass: "emitted",
    words,
    summary,
    contract: STAKING,
    source: { block, txHash },
  };
}

/** One touch's stake change, which LQTYStaking does not emit. */
export function stChangeProv(txHash: string, block: string, before: string, after: string): Provenance {
  return {
    kind: "chain-derived",
    pclass: "emitted",
    words: NOTES.change,
    summary:
      "Staked or unstaked — the event's StakeChanged _newStake, less the stake before it. LQTYStaking emits no amount moved.",
    formula: "_newStake − stake before",
    inputs: [
      { label: "stake before", value: before, kind: "derived", pclass: "indexed" },
      { label: "_newStake", value: after, kind: "chain", pclass: "emitted" },
    ],
    contract: STAKING,
    source: { block, txHash },
  };
}

/** A figure the index replays (rails-server mig 502); the logs emit none. */
export function stReplayedProv(summary: string, words: ReceiptNote): Provenance {
  return { kind: "derived", pclass: "indexed", words, summary, via: INDEX_VIA };
}
