// What a position held at a row whose log states no balance (a challenge, a
// sale, a change of owner, a denial). The contract logs every change of its
// collateral and debt in a MintingUpdate, so between two of them the older
// one's figures stand. Relative imports only, so the unit tests read it.

import { inChainOrder } from "../shared/event-order";
import type { BaseActivityEvent, FrankencoinContext } from "../shared/types/event-shape";

type FrankencoinRow = BaseActivityEvent & { context: { protocol: "frankencoin"; data: FrankencoinContext } };

export interface FrankencoinHeld {
  /** The ledger row's figures: the sale's change where the row is a sale, else
   *  a balance nothing moved. */
  ctx: FrankencoinContext;
  /** The transaction that logged them. */
  txHash: string;
  blockNumber: number;
  /** The row is a sale. */
  sold: boolean;
}

export const FRANKENCOIN_SALES: ReadonlySet<FrankencoinContext["eventType"]> = new Set<FrankencoinContext["eventType"]>(
  ["challenge_succeeded", "forced_sale"],
);
const isLedger = (e: FrankencoinRow) => e.context.data.collateral != null && e.context.data.minted != null;

/** `ctx`'s balances after it, moved by nothing. */
function unmoved(ctx: FrankencoinContext): FrankencoinContext {
  const { collateral, minted, liqPrice, raw } = ctx;
  return {
    ...ctx,
    collateralBefore: collateral,
    mintedBefore: minted,
    liqPriceBefore: liqPrice,
    raw: { ...raw, collateralBefore: raw?.collateral, mintedBefore: raw?.minted, priceBefore: raw?.price },
    firstState: undefined,
    beforeReadAtBlock: undefined,
  };
}

/** The balances at each row that states none, by event id. A row before the
 *  first ledger row the page holds has none. Neither has a sale whose
 *  settlement is not among the rows, nor any row after it up to the next
 *  ledger row: what the sale left is not known. */
export function frankencoinHeld(events: readonly FrankencoinRow[]): Record<string, FrankencoinHeld> {
  const rows = inChainOrder(events);
  const out: Record<string, FrankencoinHeld> = {};
  let last: FrankencoinRow | null = null;
  rows.forEach((e, i) => {
    if (isLedger(e)) {
      last = e;
      return;
    }
    const inTx = (r: FrankencoinRow) => r.txHash === e.txHash && r.context.data.eventType === "auction_settlement";
    // The settlement is logged beside the sale, on either side of it.
    const isSale = FRANKENCOIN_SALES.has(e.context.data.eventType);
    const sale = isSale
      ? last && inTx(last)
        ? last
        : rows.slice(i + 1).find((r) => isLedger(r) && inTx(r))
      : undefined;
    if (isSale && !sale) last = null;
    const row = sale ?? last;
    if (!row) return;
    out[e.id] = {
      ctx: sale ? row.context.data : unmoved(row.context.data),
      txHash: row.txHash,
      blockNumber: row.blockNumber,
      sold: sale != null,
    };
  });
  return out;
}
