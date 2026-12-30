// A Liquity V1 Stability Pool deposit's lifetime flows (one-token-flows.ts): the
// LUSD put in, less what was withdrawn and what liquidations used, is the
// deposit. The pool pays the ETH and LQTY out at every event, so the position
// holds neither; the overview, the events and the live row state them.
//
// The index records what liquidations used of a deposit at its next event, with
// no date for each liquidation. A stretch in which they used some is therefore
// not known between its two events.

import type { FlowBucket } from "@/lib/shared/flows-timeline";
import { TOKEN_ADDRESSES } from "@/lib/shared/token-addresses";
import type { LiquityV1DepositDay, LiquityV1DepositEventRow } from "@/lib/sources/api/liquity-v1-sp";
import { BEHIND_WHY, tokenFlows, tokenFlowsFromDays, type TokenFlows, type TokenFlowsInput } from "./one-token-flows";
import { big, depositLegs, type DepositNow } from "./sp-math";

const ZERO = BigInt(0);

const D = {
  deposited: "v1-sp-deposited",
  withdrawn: "v1-sp-withdrawn",
  burned: "v1-sp-burned",
} as const;

export const DEPOSIT_WHY = {
  used: "liquidations used some of the deposit between these two events, and the day of each was not read",
  since: "liquidations have used some of the deposit since its last event, and the day of each was not read",
  unread: "what liquidations have done since the last event was not read",
} as const;

const BUCKETS: FlowBucket[] = [
  { key: D.deposited, label: "Deposited", event: "Deposit", side: "collateral", dir: "in" },
  { key: D.withdrawn, label: "Withdrawn", event: "Withdrawal", side: "collateral", dir: "out" },
  {
    key: D.burned,
    label: "Used by liquidations",
    event: "",
    flow: "movement",
    side: "collateral",
    dir: "out",
    tone: "liquidation",
    hatch: "forward",
  },
];

/** `now` null: the pool's figures at head were not read or, with `behind`, are of
 *  an event the index has not. */
type Opts = { open: boolean; now: DepositNow | null; behind?: boolean; nowSec: number };

const input = ({ open, now, behind, nowSec }: Opts): TokenFlowsInput => ({
  symbol: "LUSD",
  address: TOKEN_ADDRESSES.LUSD,
  label: "LUSD deposit",
  nouns: { position: "deposit", first: "balance" },
  heldBasis: "the deposit recorded at its last event; the pool records a deposit only then.",
  rest: "Used since the last event",
  restNote: "the LUSD liquidations used since the last event",
  buckets: BUCKETS,
  open,
  nowSec,
  now: now?.now ?? null,
  pending: now ? { [D.burned]: now.pendingLoss } : {},
  readAt: now?.block,
  sinceGap: !now ? (behind ? BEHIND_WHY : DEPOSIT_WHY.unread) : now.pendingLoss > ZERO ? DEPOSIT_WHY.since : null,
});

export function spDepositFlows(rowsAsc: LiquityV1DepositEventRow[], o: Opts): TokenFlows | null {
  return tokenFlows(
    rowsAsc.map((r) => {
      const g = depositLegs(r);
      return {
        id: r.event_key,
        ts: Number(r.block_timestamp),
        block: Number(r.block_number),
        tx: r.tx_hash,
        legs: { [D.deposited]: g.deposited, [D.withdrawn]: g.withdrawn, [D.burned]: g.burned },
        held: g.deposit,
        gap: g.burned > ZERO ? DEPOSIT_WHY.used : null,
      };
    }),
    input(o),
  );
}

/** From the day rows (/stability-pool/flows/daily). */
export function spDepositFlowsFromDays(rows: LiquityV1DepositDay[], o: Opts): TokenFlows | null {
  return tokenFlowsFromDays(
    rows.map((r) => ({
      day: r.day,
      ts: Number(r.last_timestamp),
      events: r.events,
      txs: r.txs,
      sums: { [D.deposited]: big(r.deposited), [D.withdrawn]: big(r.withdrawn), [D.burned]: big(r.burned) },
      held: big(r.deposit),
      gap: r.did_burn ? DEPOSIT_WHY.used : null,
    })),
    input(o),
  );
}
