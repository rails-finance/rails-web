// svpETH holders' pETH rewards that the fee router holds and has not
// forwarded to the vault (ui-jobs 928). The vault pays pETH rewards in a
// per-holder stream: the keeper's `pokeRewards` pulls the router's claimable
// for the vault and moves the vault's per-share accumulator. With no poke,
// the claimable grows and no holder's `pendingReward` moves, so the share of
// it owed to one holder is an estimate: claimable × the holder's shares ÷ the
// vault's total supply, all at the head block. The pETH map's svpETH box and
// the places section's svpETH row each say it in one muted line; the figure
// is peth-ledger.ts's `svpethRewardsOwed`. Pure, and imports nothing, so
// scripts/test loads it directly.

/** The day of the keeper's last `pokeRewards` on the svpETH vault, its last
 *  RewardsAccrued: Sepolia block 12,149,158, tx
 *  0xd2f97cd9229ba4769378f58c6ea4fbe9db6c6cb610912aeca260b3914c759094. */
export const SVPETH_REWARDS_SINCE = "16 Nov";

/** The line's words either side of the figure. */
export const SVPETH_REWARDS_WORDS = {
  before: `pETH rewards not forwarded since ${SVPETH_REWARDS_SINCE}: about`,
  after: "owed to this address",
} as const;
