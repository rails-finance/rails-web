// The Lido Lend map's state from its read, on the server: Morpho's rail map
// (lib/morpho/rail-map.ts) over the rail answer (GET /api/lido-lend/rail/
// :address, lib/sources/api/lido-lend.ts `readLidoLendRail`), whose slots
// Lido Lend fills (the Settle route, the activation, freeze and ban marks)
// and whose vault it serves. A market's and its vault's routes link to the
// address's position page in that market.

import { buildMorphoRailModel, morphoRailGroups, type MorphoRailContext } from "@/lib/morpho/rail-map";
import type { MorphoRailAnswer } from "@/lib/morpho/rail-map-answer";
import { railTxFromParam } from "@/lib/shared/rail-map/tx";
import { LIDO_LEND_MARKETS, lidoLendPositionHref } from "@/lib/lido-lend/deployment";
import type { MorphoMapViewState } from "@/app/(app)/ethereum/morpho/map/[address]/map-view";
import { LIDO_LEND_RAIL_COPY } from "@/lib/lido-lend/rail-copy";

export function lidoLendRailContext(address: string, answer: MorphoRailAnswer): MorphoRailContext {
  return {
    groups: morphoRailGroups(answer),
    copy: LIDO_LEND_RAIL_COPY,
    now: Math.floor(Date.now() / 1000),
    positionHref: (id) => lidoLendPositionHref(id, address),
    vaultHref: (vault) => {
      const m = LIDO_LEND_MARKETS.find((x) => x.vault.address === vault.toLowerCase());
      return m ? lidoLendPositionHref(m.id, address) : lidoLendPositionHref(LIDO_LEND_MARKETS[0].id, address);
    },
  };
}

export function lidoLendMapState(
  address: string,
  answer: MorphoRailAnswer | null,
  tx?: string | string[] | null,
): MorphoMapViewState {
  if (answer == null) return { kind: "unread" };
  const ctx = lidoLendRailContext(address, answer);
  return {
    kind: "ok",
    model: buildMorphoRailModel(answer, ctx, { tx: railTxFromParam(tx) }),
    groups: [...ctx.groups],
    moreVaults: [],
    vaultHistory: null,
  };
}
