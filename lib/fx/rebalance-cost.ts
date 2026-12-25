// What rebalances cost an f(x) position's owner, against the pool's bounty:
// the collateral they took, at the oracle's min price at the block before each
// (the price they were judged at), beside the debt they cleared. In fxUSD, as
// the Lifetime flows are (lib/fx/flows.ts).
//
// Client-safe.

import { FXF, type FxFlowKind, type FxReplayed } from "@/lib/fx/flows";
import type { FxStateAt } from "@/lib/sources/chain/fx-event-state";

export interface FxRebalanceCost {
  /** Collateral taken, in fxUSD. */
  taken: number;
  /** fxUSD of debt cleared. */
  cleared: number;
  /** The pool's bounty over that debt, each block's at its own ratio. */
  bounty: number;
  /** The ratio, where every rebalance had the same one. */
  ratio: number | null;
  /** When each rebalance counted ran, in unix seconds. */
  times: number[];
}

/** Over the whole history. Null where no rebalance moved the position, where a
 *  rebalance's min price or bounty is unread, and where a rebalance shares its
 *  block with a redemption or a liquidation: the pool's reads give the block's
 *  whole change, so what the rebalance took is not known. */
export function fxRebalanceCost(
  replayed: readonly FxReplayed[],
  reads: Record<string, FxStateAt>,
): FxRebalanceCost | null {
  const out = { taken: 0, cleared: 0, bounty: 0 };
  const times: number[] = [];
  const ratios = new Set<number>();
  const blocks = new Map<number, Set<FxFlowKind>>();
  for (const { row } of replayed)
    if (row.kind !== "operate") blocks.set(row.block, (blocks.get(row.block) ?? new Set()).add(row.kind));
  if ([...blocks.values()].some((kinds) => kinds.has("rebalance") && kinds.size > 1)) return null;
  for (const r of replayed) {
    if (r.row.kind === "operate" || r.row.kind === "liquidation") continue;
    const sum = (bucket: string) => r.legs.reduce((t, l) => (l.bucket === bucket ? t + l.amount : t), 0);
    const taken = sum(FXF.collRebalanced);
    const cleared = sum(FXF.debtRebalanced);
    if (taken === 0 && cleared === 0) continue;
    const before = reads[String(r.row.block - 1)];
    const price = Number(before?.minPrice ?? 0) / 1e18;
    // A fall with no row of its own is booked on the next row.
    if (r.unrecorded || !(price > 0) || before?.rebalanceBonus == null) return null;
    const ratio = Number(before.rebalanceBonus) / 1e9;
    ratios.add(ratio);
    times.push(r.row.ts);
    out.taken += taken * price;
    out.cleared += cleared;
    out.bounty += cleared * ratio;
  }
  return ratios.size === 0 ? null : { ...out, ratio: ratios.size === 1 ? [...ratios][0] : null, times };
}
