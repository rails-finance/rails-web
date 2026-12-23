// What rebalances cost an f(x) position's owner, against the pool's bounty:
// the collateral they took, at the oracle's min price at the block before each
// (the price they were judged at), beside the debt they cleared. In fxUSD, as
// the Lifetime flows are (lib/fx/flows.ts).
//
// Client-safe.

import { FXF, type FxReplayed } from "@/lib/fx/flows";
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
}

/** Over the whole history. Null where no rebalance moved the position, or
 *  where a rebalance's min price or bounty is unread. */
export function fxRebalanceCost(
  replayed: readonly FxReplayed[],
  reads: Record<string, FxStateAt>,
): FxRebalanceCost | null {
  const out = { taken: 0, cleared: 0, bounty: 0 };
  const ratios = new Set<number>();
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
    out.taken += taken * price;
    out.cleared += cleared;
    out.bounty += cleared * ratio;
  }
  return ratios.size === 0 ? null : { ...out, ratio: ratios.size === 1 ? [...ratios][0] : null };
}

const fxusd = (n: number) =>
  `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} fxUSD`;

/** The Flows note's sentences on it. */
export function fxRebalanceCostWords({ taken, cleared, bounty, ratio }: FxRebalanceCost): string {
  const over = taken - cleared;
  const rest = over - bounty;
  const named = ratio != null ? `${(ratio * 100).toFixed(2).replace(/\.?0+$/, "")}% bounty` : "bounty";
  const cost = `At the oracle's min price at the block before each, the collateral rebalances took was worth ${fxusd(taken)}, ${fxusd(Math.abs(over))} ${over >= 0 ? "more" : "less"} than the ${fxusd(cleared)} of debt they cleared.`;
  // Within half a basis point of the debt, the two agree but for rounding.
  if (Math.abs(rest) < Math.max(0.01, cleared * 5e-5))
    return `${cost} That is the pool's ${named} on the debt, which the owner pays.`;
  return `${cost} The pool's ${named} on that debt, which the owner pays, comes to ${fxusd(bounty)}; the ${fxusd(Math.abs(rest))} between the two is the price's change from that block to the rebalance's.`;
}
