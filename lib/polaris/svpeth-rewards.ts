// svpETH holders' pETH rewards that the Fee router holds and has not
// forwarded to the vault (ui-jobs 928). The vault pays pETH rewards in a
// per-holder stream: the keeper's `pokeRewards` pulls the router's claimable
// for the vault and moves the vault's per-share accumulator. With no poke,
// the claimable grows and no holder's `pendingReward` moves, so the share of
// it owed to one holder is an estimate: claimable × the holder's shares ÷ the
// vault's total supply, all at the head block. The pETH map's svpETH box and
// the places section's svpETH row each say it in one muted line
// (`svpethRewardsOwed`). Pure, and imports nothing, so scripts/test loads it
// directly.

/** The day of the keeper's last `pokeRewards` on the svpETH vault, its last
 *  RewardsAccrued: Sepolia block 12,149,158, tx
 *  0xd2f97cd9229ba4769378f58c6ea4fbe9db6c6cb610912aeca260b3914c759094. */
export const SVPETH_REWARDS_SINCE = "16 Nov";

/** The line's words either side of the figure. */
export const SVPETH_REWARDS_WORDS = {
  before: `pETH rewards not forwarded since ${SVPETH_REWARDS_SINCE}: about`,
  after: "owed to this address",
} as const;

/** The least claimable for the vault that shows the line: 1 pETH. The date
 *  above is one reading. Were the keeper to poke again, the claimable would
 *  fall to about 0.09 pETH between pokes, and the line would be false; 1 pETH
 *  is several pokes' worth, so the line shows only while the pokes stay
 *  stopped. */
export const SVPETH_REWARDS_MIN_CLAIMABLE = BigInt("1000000000000000000");

type Raw = bigint | string | null | undefined;

/** The pETH owed to an svpETH holder that the Fee router holds for the vault
 *  and has not forwarded: claimable × shares ÷ supply. Null where no line is
 *  shown: a read failed or is absent, the claimable is under
 *  SVPETH_REWARDS_MIN_CLAIMABLE, the holder has no shares, or the supply is
 *  0. */
export function svpethRewardsOwed(shares: Raw, supply: Raw, claimable: Raw): bigint | null {
  if (shares == null || supply == null || claimable == null) return null;
  const [s, t, c] = [BigInt(shares), BigInt(supply), BigInt(claimable)];
  if (s <= BigInt(0) || t <= BigInt(0) || c < SVPETH_REWARDS_MIN_CLAIMABLE) return null;
  return (c * s) / t;
}
