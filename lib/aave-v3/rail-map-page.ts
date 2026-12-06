// The Aave V3 map page's state from its read (ui-jobs 963), on the server:
// the page reads it, and scripts/test renders the view from it, so a test
// builds the model the page builds. `tx` is the page's `?tx=`. SparkLend's
// map page builds its state through `aaveFamilyMapState` on its deployment.

import { aaveShort, buildAaveRailModel, aaveRailAnswerReserves, type AaveRailContext } from "@/lib/aave-v3/rail-map";
import { aaveRailReserves } from "@/lib/aave-v3/rail-map-family";
import type { AaveRailRead } from "@/lib/aave-v3/rail-map-load";
import { AAVE_V3_RAIL, type AaveRailDeployment, type AaveRailReserve } from "@/lib/aave-v3/rail-map-layout";
import { V3_SYMBOL_BY_ADDR } from "@/lib/aave-v3/asset-catalog";
import { railTxFromParam } from "@/lib/shared/rail-map/tx";
import type { RailModel } from "@/lib/shared/rail-map/types";

/** A map page's state: the model and the reserves it draws, or the index
 *  unread. */
export type AaveFamilyMapState = { kind: "ok"; model: RailModel; reserves: AaveRailReserve[] } | { kind: "unread" };

/** What a deployment's page reads beside the answer: its catalog's symbols
 *  and the page of the address's position in a market; `delegates`, each
 *  reserve's third parties by name where they are not the credit delegates
 *  (Aave V4's position managers). */
export interface AaveFamilyPage {
  deployment: AaveRailDeployment;
  symbolByAddr: Readonly<Record<string, string>>;
  positionHref: (address: string, market: string) => string;
  delegates?: (read: AaveRailRead) => Record<string, string[]>;
  /** Each reserve's third parties on its supply, by "<market>:<reserve>",
   *  and whether a collateral switch was theirs (Aave V4). */
  supplyParties?: (read: AaveRailRead) => Record<string, { names: string[]; atMark: boolean }>;
}

const AAVE_V3_PAGE: AaveFamilyPage = {
  deployment: AAVE_V3_RAIL,
  symbolByAddr: V3_SYMBOL_BY_ADDR,
  positionHref: (address, market) => `/ethereum/aave-v3/${address}${market === "core" ? "" : `?market=${market}`}`,
};

/** A token's symbol: the catalog's, the token's metadata's, or its address's head. */
const symbolOf =
  (tokens: AaveRailRead["tokens"], catalog: Readonly<Record<string, string>>) =>
  (address: string): string =>
    catalog[address] ?? tokens[address]?.symbol ?? `${address.slice(0, 6)}…${address.slice(-4)}`;

/** Each reserve's delegates, short, by "<market>:<reserve>". */
const delegatesOf = (read: AaveRailRead): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  for (const f of read.answer.footpaths) (out[`${f.market}:${f.reserve}`] ??= []).push(aaveShort(f.delegate));
  return out;
};

/** The model's context for an address: the map's reserves, from the
 *  markets page's roster and the answer; its tokens; its position links. */
function railContext(address: string, read: AaveRailRead, page: AaveFamilyPage): AaveRailContext {
  const dep = page.deployment;
  const reserves = aaveRailReserves(
    read.roster,
    aaveRailAnswerReserves(read.answer, symbolOf(read.tokens, page.symbolByAddr), dep),
    (page.delegates ?? delegatesOf)(read),
    dep,
  );
  const above = page.supplyParties?.(read) ?? {};
  for (const r of reserves) {
    const p = above[`${r.market}:${r.address}`];
    if (p?.names.length) Object.assign(r, { supplyParties: p.names, partyAtMark: p.atMark });
  }
  return {
    reserves,
    tokens: read.tokens,
    emodeLabels: read.roster?.emode,
    positionHref: (market) => page.positionHref(address, market),
    deployment: dep,
  };
}

/** A deployment's map page state (SparkLend's, lib/spark/rail-map-page.ts). */
export function aaveFamilyMapState(
  address: string,
  read: AaveRailRead | null,
  tx: string | string[] | null | undefined,
  page: AaveFamilyPage,
): AaveFamilyMapState {
  if (read == null) return { kind: "unread" };
  const ctx = railContext(address, read, page);
  return {
    kind: "ok",
    model: buildAaveRailModel(read.answer, ctx, { tx: railTxFromParam(tx) }),
    reserves: [...ctx.reserves],
  };
}

export const aaveMapState = (
  address: string,
  read: AaveRailRead | null,
  tx?: string | string[] | null,
): AaveFamilyMapState => aaveFamilyMapState(address, read, tx, AAVE_V3_PAGE);
