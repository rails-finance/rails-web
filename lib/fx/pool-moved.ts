// What an f(x) pool moved on a position with no transaction of its owner's:
// funding, rebalances, redemptions and pool-wide liquidations take collateral;
// the last three clear debt, and other positions' bad debt adds some. The
// position's liquidations are not counted here. The figures are the Lifetime
// flows replay's (lib/fx/flows.ts), which reads the pool before and after each
// event, and what has moved between the last event and the settled read.
//
// Client-safe.

import type { Provenance } from "@/components/shared/provenance";
import { FXF, type FxReplayed } from "@/lib/fx/flows";

export interface FxPoolMoved {
  /** Collateral taken, in the normalized unit. */
  collateral: number;
  /** fxUSD of debt cleared by rebalances, redemptions and pool-wide
   *  liquidations. */
  cleared: number;
  /** fxUSD of other positions' bad debt added. */
  added: number;
}

const COLL = new Set<string>([FXF.funding, FXF.collRebalanced, FXF.collRedeemed, FXF.collPoolLiq]);
const CLEARED = new Set<string>([FXF.debtRebalanced, FXF.debtRedeemed, FXF.debtPoolLiq]);

/** Over the rows from `from` (unix seconds; absent, the whole history).
 *  `settled` is what an open position holds now, null on an ended one. Null
 *  where a side of it is not read: what moved since the last event is then not
 *  known. */
export function fxPoolMoved(
  replayed: readonly FxReplayed[],
  settled: { colls: number | null; debts: number | null } | null,
  from?: number,
): FxPoolMoved | null {
  if (settled && (settled.colls == null || settled.debts == null)) return null;
  const out: FxPoolMoved = { collateral: 0, cleared: 0, added: 0 };
  for (const r of replayed) {
    if (from != null && r.row.ts < from) continue;
    for (const l of r.legs) {
      if (COLL.has(l.bucket)) out.collateral += l.amount;
      else if (CLEARED.has(l.bucket)) out.cleared += l.amount;
      else if (l.bucket === FXF.badDebt) out.added += l.amount;
    }
  }
  const last = replayed.at(-1);
  if (last && settled?.colls != null) out.collateral += last.coll - settled.colls;
  if (last && settled?.debts != null) {
    const since = settled.debts - last.debt;
    if (since > 0) out.added += since;
    else out.cleared -= since;
  }
  return out;
}

const prov = (summary: string, formula: string): Provenance => ({
  kind: "derived",
  via: "from the pool's getPosition before and after each event of the position, and at the settled block",
  summary,
  formula,
});

/** The three figures' receipts. */
export const FX_POOL_MOVED_PROV = {
  collateral: prov(
    "Collateral the pool took with no transaction of the owner's: funding between the position's events and inside its transactions, and what rebalances, redemptions and pool-wide liquidations took.",
    "funding + rebalances + redemptions + pool-wide liquidations",
  ),
  cleared: prov(
    "Debt the pool cleared with no transaction of the owner's: what rebalances, redemptions and pool-wide liquidations removed.",
    "rebalances + redemptions + pool-wide liquidations",
  ),
  added: prov(
    "Other positions' bad debt the pool added to this one through its debt index.",
    "Σ (rawDebts before one event − rawDebts after the event before)",
  ),
} satisfies Record<string, Provenance>;
