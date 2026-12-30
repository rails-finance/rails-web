// What happened to a Stability Pool deposit between its touches, placed at the
// time it happened, for the position page's flows (sp-flow-timelines.ts). The
// pool writes a burn and the collateral paid for it only at the next touch; the
// liquidations read (/stability-pool/liquidations) holds each one's own block,
// time and amounts. A stretch whose liquidations were not read, or do not add up
// to its closing touch, is not known: its amounts stay on that touch, and the
// days inside it state no balance. Pure, so scripts/test loads it.

import type {
  LiquityV2DepositEventRow,
  LiquityV2DepositLiquidation,
  LiquityV2DepositLiquidationsResponse,
  LiquityV2DepositStretch,
} from "@/lib/sources/api/liquity-v2-sp";
import { big, max0, type DepositNow } from "./sp-math";

const ZERO = BigInt(0);

/** The deposit and the collateral it is owed right after one liquidation. */
export interface PlacedLiquidation {
  row: LiquityV2DepositLiquidation;
  burned: bigint;
  paid: bigint;
  deposit: bigint;
  owed: bigint;
}

/** One stretch, from a touch to the next, or to today (`open`). */
export interface PlacedStretch {
  /** The index of the touch it starts at, oldest first. */
  from: number;
  open: boolean;
  liquidations: PlacedLiquidation[];
  /** Why its days state no balance; null where they are known. */
  unknown: string | null;
}

export const STRETCH_WHY = {
  unread: "the liquidations between these two events were not read",
  unsettled: "the liquidations between these two events do not add up to what the second one recorded",
  withdrawn: "the admin withdrew the pool's collateral between these two events",
  long: "this deposit has too many events for the page to place each liquidation between them",
  openUnread: "the liquidations since the last event were not read",
  yieldUnread: "the yield since the last event was not read",
  behind: "it has a newer event that the page has not read yet",
} as const;

type Read = Pick<LiquityV2DepositLiquidationsResponse<string>, "stretches" | "since_last_touch">;

function place(s: LiquityV2DepositStretch, deposit: bigint, owed: bigint): PlacedLiquidation[] {
  let d = deposit;
  let o = owed;
  return s.liquidations.map((row) => {
    const burned = big(row.bold_lost);
    const paid = big(row.coll_gained);
    d = max0(d - burned);
    o += paid;
    return { row, burned, paid, deposit: d, owed: o };
  });
}

/** Every stretch that holds a liquidation or is not known. `rowsAsc`: the
 *  deposit's touches, oldest first; `read` null where the read gave none;
 *  `now` the pool's figures at head, null where they were not read. */
export function placeStretches(
  rowsAsc: LiquityV2DepositEventRow<string>[],
  read: Read | null,
  o: {
    open: boolean;
    now: DepositNow | null;
    /** The block the admin withdrew the pool's collateral at (Ebisu). */
    withdrawnAt?: number;
  },
): PlacedStretch[] {
  const byClose = new Map((read?.stretches ?? []).flatMap((s) => (s.to ? [[s.to.event_key, s] as const] : [])));
  const out: PlacedStretch[] = [];
  for (let i = 1; i < rowsAsc.length; i++) {
    const row = rowsAsc[i];
    // Nothing was burned or paid, so no liquidation reached the deposit.
    if (big(row.deposit_loss) === ZERO && big(row.coll_gain_since) === ZERO) continue;
    const s = byClose.get(row.event_key);
    const adds = s?.reconciles === true && s.from.event_key === rowsAsc[i - 1].event_key;
    out.push({
      from: i - 1,
      open: false,
      liquidations: adds ? place(s, big(row.deposit_before), big(row.stash_before)) : [],
      unknown: adds
        ? null
        : !read
          ? STRETCH_WHY.unread
          : o.withdrawnAt != null &&
              Number(rowsAsc[i - 1].block_number) < o.withdrawnAt &&
              Number(row.block_number) >= o.withdrawnAt
            ? STRETCH_WHY.withdrawn
            : STRETCH_WHY.unsettled,
    });
  }
  const last = rowsAsc.length - 1;
  if (!o.open || last < 0) return out;
  const since = read?.since_last_touch;
  if (since && since.from.event_key === rowsAsc[last].event_key) {
    const liquidations = place(since, big(rowsAsc[last].deposit_after), big(rowsAsc[last].stash_after));
    if (liquidations.length > 0) out.push({ from: last, open: true, liquidations, unknown: null });
    return out;
  }
  const untouched = o.now != null && o.now.pendingLoss === ZERO && o.now.collSinceTouch === ZERO;
  if (!untouched) out.push({ from: last, open: true, liquidations: [], unknown: STRETCH_WHY.openUnread });
  return out;
}

/** What a stretch's liquidations burned and paid in all. */
export const stretchTotals = (s: Pick<PlacedStretch, "liquidations"> | undefined) => ({
  burned: (s?.liquidations ?? []).reduce((a, l) => a + l.burned, ZERO),
  paid: (s?.liquidations ?? []).reduce((a, l) => a + l.paid, ZERO),
});
