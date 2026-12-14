// The Liquity V2 map page's state from its answer (ui-jobs 875), on the
// server: the page reads it, and scripts/test renders the view from it, so a
// test builds the model the page builds. `tx` is the page's `?tx=`.

import {
  LIQUITY_V2_RAIL_CONFIG,
  buildLiquityRailModel,
  liquityRailAnswer,
  liquityRouteTimelineHref,
  type LiquityRailAnswer,
  type LiquityRailContext,
} from "@/lib/liquity-v2/rail-map";
import { RAIL_TX_HASH, railEmbedGroup, railTxFromParam } from "@/lib/shared/rail-map/tx";
import type { RailModel, RailTx } from "@/lib/shared/rail-map/types";
import { liquityV2DepositHref, LIQUITY_V2_BASE_PATH, normalizeSpBranch } from "@/lib/liquity-v2/sp-routes";
import type { LiquityMapViewState } from "@/app/(map)/ethereum/liquity-v2/map/[address]/map-view";

/** The pop-ups' links for an address: its Troves, its deposits, and a
 *  route's one place's timeline filtered to the route (ui-jobs 947). */
export function liquityRailContext(address: string): LiquityRailContext {
  return {
    troveHref: (symbol, id) => `${LIQUITY_V2_BASE_PATH}/trove/${symbol}/${id}`,
    depositHref: (symbol) => liquityV2DepositHref(normalizeSpBranch(symbol) ?? "WETH", address),
    timelineHref: (routeId, place) => liquityRouteTimelineHref(place.href, routeId, address),
  };
}

/** The protocol map's model (ui-jobs 1028): an answer with no rows, so
 *  every line is drawn unused, for no address. */
export function liquityProtocolMapModel(): RailModel {
  return buildLiquityRailModel(liquityRailAnswer({ status: "ok", rows: [] }), liquityRailContext(""));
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

/** What the map page marks for `?tx=` and `?focus=`, with the strip's
 *  notice where it cannot place the transaction. */
export interface LiquityMapMark {
  focus: string | null;
  marked: string[];
  tx: RailTx | null;
  notice: string | null;
  /** The bands whose heads keep their own ink: a lit Trove's branch
   *  (`?trove=`, ui-jobs 987). */
  bright?: string[];
}

/** `liquityMapTx` on the rows the page read; where they do not hold a
 *  well-formed `?tx=`, the transaction read alone as the event page reads it
 *  (`readTx`, GET /api/liquity-v2/rail/<address>?tx=<hash>), so an older
 *  transaction of a busy address lights too. A hit in the rows makes no
 *  second read. Where neither places it, the rows' notice. */
export async function liquityMapMark(
  address: string,
  answer: LiquityRailAnswer | null,
  tx: string | string[] | null | undefined,
  focus: string | null | undefined,
  readTx: (address: string, tx: string) => Promise<LiquityRailAnswer | null>,
): Promise<LiquityMapMark> {
  const m = liquityMapTx(address, answer, tx, focus);
  const hash = railTxFromParam(tx);
  if (m.tx || !hash || answer == null) return { ...m, notice: null };
  const s = liquityMapState(address, answer, hash);
  const notice = s.kind === "ok" ? s.model.txNotice : null;
  if (s.kind !== "ok" || s.model.gap != null || !RAIL_TX_HASH.test(hash)) return { ...m, notice };
  const alone = liquityMapTx(address, await readTx(address, hash), hash, focus);
  return alone.tx ? { ...alone, notice: null } : { ...m, notice };
}
