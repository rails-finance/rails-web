// The Aave V3 map page's state from its read (ui-jobs 963), on the server:
// the page reads it, and scripts/test renders the view from it, so a test
// builds the model the page builds. `tx` is the page's `?tx=`.

import { aaveShort, buildAaveRailModel, aaveRailAnswerReserves, type AaveRailContext } from "@/lib/aave-v3/rail-map";
import { aaveRailReserves } from "@/lib/aave-v3/rail-map-family";
import type { AaveRailRead } from "@/lib/aave-v3/rail-map-load";
import { V3_SYMBOL_BY_ADDR } from "@/lib/aave-v3/asset-catalog";
import { railTxFromParam } from "@/lib/shared/rail-map/tx";
import type { AaveMapViewState } from "@/app/(app)/ethereum/aave-v3/map/[address]/map-view";

/** A token's symbol: the catalog's, the token's metadata's, or its address's head. */
const symbolOf =
  (tokens: AaveRailRead["tokens"]) =>
  (address: string): string =>
    V3_SYMBOL_BY_ADDR[address] ?? tokens[address]?.symbol ?? `${address.slice(0, 6)}…${address.slice(-4)}`;

/** Each reserve's delegates, short, by "<market>:<reserve>". */
const delegatesOf = (read: AaveRailRead): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  for (const f of read.answer.footpaths) (out[`${f.market}:${f.reserve}`] ??= []).push(aaveShort(f.delegate));
  return out;
};

/** The model's context for an address: the map's reserves, from the
 *  markets page's roster and the answer; its tokens; its position links. */
export function aaveRailContext(address: string, read: AaveRailRead): AaveRailContext {
  return {
    reserves: aaveRailReserves(
      read.roster,
      aaveRailAnswerReserves(read.answer, symbolOf(read.tokens)),
      delegatesOf(read),
    ),
    tokens: read.tokens,
    emodeLabels: read.roster?.emode,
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
