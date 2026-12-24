import { forkPositionsTable } from "@/components/protocol/liquity-family/fork-positions-table";
import { DEBT_SYMBOL, EBISU_SHUTDOWN } from "@/lib/ebisu/asset-catalog";
import type { EbisuTroveSummary } from "@/lib/sources/api/ebisu-troves";

export const EBISU_POSITIONS_TABLE = forkPositionsTable<EbisuTroveSummary>({
  family: "ebisu",
  name: "Ebisu",
  stable: DEBT_SYMBOL,
  shutDownAt: EBISU_SHUTDOWN.at,
  dormant: (t) => t.isZombie,
});
