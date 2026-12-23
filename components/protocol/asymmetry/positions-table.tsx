import { forkPositionsTable } from "@/components/protocol/liquity-family/fork-positions-table";
import { DEBT_SYMBOL, indexZombie } from "@/lib/asymmetry/asset-catalog";
import type { AsymmetryTroveSummary } from "@/lib/sources/api/asymmetry-troves";

export const ASYMMETRY_POSITIONS_TABLE = forkPositionsTable<AsymmetryTroveSummary>({
  family: "asymmetry",
  name: "Asymmetry",
  stable: DEBT_SYMBOL,
  dormant: (t) => indexZombie(t.status, t.debt),
});
