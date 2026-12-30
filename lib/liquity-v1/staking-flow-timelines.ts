// A Liquity V1 LQTY stake's lifetime flows (one-token-flows.ts): the LQTY staked,
// less what was unstaked, is the stake, which moves only at the staker's events.
// Every event pays out the LUSD and ETH fees, so the position holds neither; the
// overview, the events and the live row state them.

import type { FlowBucket } from "@/lib/shared/flows-timeline";
import { TOKEN_ADDRESSES } from "@/lib/shared/token-addresses";
import type { LiquityV1StakeDay, LiquityV1StakeEventRow } from "@/lib/sources/api/liquity-v1-staking";
import { BEHIND_WHY, tokenFlows, tokenFlowsFromDays, type TokenFlows, type TokenFlowsInput } from "./one-token-flows";
import { big, stakeLegs, type StakeNow } from "./staking-math";

const D = { staked: "v1-st-staked", unstaked: "v1-st-unstaked" } as const;

const BUCKETS: FlowBucket[] = [
  { key: D.staked, label: "Put in", event: "Stake", side: "collateral", dir: "in", totalWord: "put in" },
  { key: D.unstaked, label: "Unstaked", event: "Unstake", side: "collateral", dir: "out" },
];

/** `behind`: the chain has an event the index has not read. */
type Opts = { open: boolean; now: StakeNow | null; behind?: boolean; nowSec: number };

const input = ({ open, now, behind, nowSec }: Opts): TokenFlowsInput => ({
  symbol: "LQTY",
  address: TOKEN_ADDRESSES.LQTY,
  label: "LQTY stake",
  nouns: { position: "wallet", first: "stake" },
  heldBasis: "the stake after its last event; only the staker's events move it.",
  buckets: BUCKETS,
  open,
  nowSec,
  now: now?.stake ?? null,
  sinceGap: null,
  todayGap: behind ? BEHIND_WHY : null,
});

export function stStakeFlows(rowsAsc: LiquityV1StakeEventRow[], o: Opts): TokenFlows | null {
  return tokenFlows(
    rowsAsc.map((r) => {
      const g = stakeLegs(r);
      return {
        id: r.event_key,
        ts: Number(r.block_timestamp),
        block: Number(r.block_number),
        tx: r.tx_hash,
        legs: { [D.staked]: g.staked, [D.unstaked]: g.unstaked },
        held: g.stake,
        gap: null,
      };
    }),
    input(o),
  );
}

/** From the day rows (/staking/flows/daily). */
export function stStakeFlowsFromDays(rows: LiquityV1StakeDay[], o: Opts): TokenFlows | null {
  return tokenFlowsFromDays(
    rows.map((r) => ({
      day: r.day,
      ts: Number(r.last_timestamp),
      events: r.events,
      txs: r.txs,
      sums: { [D.staked]: big(r.staked), [D.unstaked]: big(r.unstaked) },
      held: big(r.stake),
      gap: null,
    })),
    input(o),
  );
}
