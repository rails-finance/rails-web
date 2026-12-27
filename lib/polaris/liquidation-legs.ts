// The liquidate row's header legs — the pool's seizure and the surplus that
// comes back to the owner — as a pure function of the row, so the header
// (components/protocol/polaris/polaris-event-header.tsx) and the verifier's
// model probe (scripts/verify/verify-polaris-chrome.mjs) read one rule.
//
// Three legs at most, in this order:
//   • Seized   — `_collLiquidated`, pETH, caution tone: the whole collateral
//                the manager took.
//   • Cleared  — `_debtLiquidated`, the market's stable, caution tone: the
//                debt the pool's deposits repaid.
//   • Claimable — `_collSurplus`, pETH, NEUTRAL tone: collateral beyond what
//                the debt needed, set aside for the owner to claim. Positive
//                (it is the owner's), no caution (the seizure carries that),
//                and no spine counterpart (the spine draws the seizure). Drawn
//                only when the surplus is above zero — a liquidation that left
//                nothing over draws two legs, not a "0 Claimable". The label
//                follows what became of it: "Claimed" once the owner has
//                claimed, "Surplus" while the pool's claims are unread.
// Each leg carries the Liquidation log's own field as its receipt.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import type { ChainTruthDelta } from "@/components/shared/chain-truth-event";
import type { PolarisContext } from "@/lib/shared/types/event-shape";
import { liquidationFieldProv, type PolarisCoords } from "@/lib/polaris/event-provenance";
import { PETH, POLARIS_MARKET_CONFIG } from "@/lib/polaris/asset-catalog";
import { polarisSurplusLabel } from "@/lib/polaris/surplus-claim";

const num = (s?: string): number => {
  const n = Number(s ?? "0");
  return Number.isFinite(n) ? n : 0;
};

export function polarisLiquidationDeltas(
  d: PolarisDeployment,
  ctx: PolarisContext,
  coords: PolarisCoords,
): ChainTruthDelta[] {
  const stable = ctx.stableSymbol;
  const stableAddr = d.contracts.markets[ctx.market].stable;
  const seized = num(ctx.collLiquidated);
  const cleared = num(ctx.debtLiquidated);
  const surplus = num(ctx.collSurplus);
  const deltas: ChainTruthDelta[] = [];
  if (seized > 0)
    deltas.push({
      value: seized,
      symbol: PETH.symbol,
      address: d.contracts.tokens.peth,
      label: "Seized",
      tone: "caution",
      prov: liquidationFieldProv(d, "collLiquidated", coords, ctx.raw?.collLiquidated),
    });
  if (cleared > 0)
    deltas.push({
      value: cleared,
      symbol: stable,
      address: stableAddr,
      label: "Cleared",
      tone: "caution",
      prov: liquidationFieldProv(d, "debtLiquidated", coords, ctx.raw?.debtLiquidated),
    });
  if (surplus > 0)
    deltas.push({
      value: surplus,
      symbol: PETH.symbol,
      address: d.contracts.tokens.peth,
      label: polarisSurplusLabel(ctx.surplus),
      prov: liquidationFieldProv(d, "collSurplus", coords, ctx.raw?.collSurplus),
      noSpineCounterpart: true,
    });
  return deltas;
}
