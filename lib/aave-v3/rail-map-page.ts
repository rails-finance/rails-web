// The Aave V3 map page's state from its read (ui-jobs 963), on the server:
// the page reads it, and scripts/test renders the view from it, so a test
// builds the model the page builds. `tx` is the page's `?tx=`.

import { buildAaveRailModel, aaveRailAnswerReserves, type AaveRailContext } from "@/lib/aave-v3/rail-map";
import { aaveRailReserves } from "@/lib/aave-v3/rail-map-family";
import type { AaveRailRead } from "@/lib/aave-v3/rail-map-load";
import { V3_SYMBOL_BY_ADDR } from "@/lib/aave-v3/asset-catalog";
import { railTxFromParam } from "@/lib/shared/rail-map/tx";
import type { AaveMapViewState } from "@/app/(app)/ethereum/aave-v3/map/[address]/map-view";

/** A token's symbol: the catalog's, the token's own, or its address's head. */
const symbolOf =
  (tokens: AaveRailRead["tokens"]) =>
  (address: string): string =>
    V3_SYMBOL_BY_ADDR[address] ?? tokens[address]?.symbol ?? `${address.slice(0, 6)}…${address.slice(-4)}`;

/** The pop-ups' links for an address: its position in a market. */
export function aaveRailContext(address: string, read: AaveRailRead): AaveRailContext {
  return {
    reserves: aaveRailReserves(aaveRailAnswerReserves(read.answer, symbolOf(read.tokens))),
    tokens: read.tokens,
    positionHref: (market) => `/ethereum/aave-v3/${address}${market === "core" ? "" : `?market=${market}`}`,
  };
}

export function aaveMapState(
  address: string,
  read: AaveRailRead | null,
  tx?: string | string[] | null,
): AaveMapViewState {
  if (read == null) return { kind: "unread" };
  const ctx = aaveRailContext(address, read);
  return {
    kind: "ok",
    model: buildAaveRailModel(read.answer, ctx, { tx: railTxFromParam(tx) }),
    reserves: [...ctx.reserves],
  };
}
