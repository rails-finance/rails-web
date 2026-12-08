// The Liquity V2 map page's state from its answer (ui-jobs 875), on the
// server: the page reads it, and scripts/test renders the view from it, so a
// test builds the model the page builds. `tx` is the page's `?tx=`.

import {
  LIQUITY_V2_RAIL_CONFIG,
  buildLiquityRailModel,
  liquityRouteTimelineHref,
  type LiquityRailAnswer,
  type LiquityRailContext,
} from "@/lib/liquity-v2/rail-map";
import { railEmbedGroup, railTxFromParam } from "@/lib/shared/rail-map/tx";
import type { RailTx } from "@/lib/shared/rail-map/types";
import { liquityV2DepositHref, LIQUITY_V2_BASE_PATH, normalizeSpBranch } from "@/lib/liquity-v2/sp-routes";
import type { LiquityMapViewState } from "@/app/(app)/ethereum/liquity-v2/map/[address]/map-view";

/** The pop-ups' links for an address: its Troves, its deposits, and a
 *  route's one place's timeline filtered to the route (ui-jobs 947). */
export function liquityRailContext(address: string): LiquityRailContext {
  return {
    troveHref: (symbol, id) => `${LIQUITY_V2_BASE_PATH}/trove/${symbol}/${id}`,
    depositHref: (symbol) => liquityV2DepositHref(normalizeSpBranch(symbol) ?? "WETH", address),
    timelineHref: (routeId, place) => liquityRouteTimelineHref(place.href, routeId, address),
  };
}

export function liquityMapState(
  address: string,
  answer: LiquityRailAnswer | null,
  tx?: string | string[] | null,
): LiquityMapViewState {
  if (answer == null) return { kind: "unread" };
  return { kind: "ok", model: buildLiquityRailModel(answer, liquityRailContext(address), { tx: railTxFromParam(tx) }) };
}

/** What the page's `?tx=` marks on the one map (ui-jobs 997): the routes
 *  the transaction travelled, lit, the branch they sit in, centred, and the
 *  transaction for the strip; none where the rows read do not hold it. A
 *  `?focus=<branch>` centres that branch where the transaction names none. */
export function liquityMapTx(
  address: string,
  answer: LiquityRailAnswer | null,
  tx: string | string[] | null | undefined,
  focus?: string | null,
): { focus: string | null; marked: string[]; tx: RailTx | null } {
  const branch = focus && LIQUITY_V2_RAIL_CONFIG.branches.some((b) => b.key === focus) ? focus : null;
  const s = tx && answer != null ? liquityMapState(address, answer, tx) : null;
  if (s?.kind !== "ok" || !s.model.tx) return { focus: branch, marked: [], tx: null };
  const used = Object.values(s.model.routes).filter((r) => r.state === "used");
  return {
    focus: railEmbedGroup(s.model.routes, null) ?? branch,
    marked: used.map((r) => `route:${r.id}`),
    tx: s.model.tx,
  };
}
