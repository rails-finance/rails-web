// The Polaris map page's state from its answer (ui-jobs 938), on the server:
// the page reads it, and scripts/test renders the view from it, so a test
// builds the model the page builds, through the same context. `tx` is the
// page's `?tx=` (ui-jobs 940).

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { buildRailModel, railTxFromParam } from "@/lib/polaris/rail-map";
import { pethRailContext } from "@/lib/polaris/peth-map-context";
import { isPethRefusal, type PethRefusal } from "@/lib/polaris/peth-page-data-shared";
import type { PolarisPethResponse } from "@/lib/sources/api/polaris-peth";
import type { MapViewState } from "@/app/(app)/sepolia/polaris/map/[address]/map-view";
import type { RailEventMapState } from "@/components/shared/rail-map/rail-event-map";

export function railMapState(
  d: PolarisDeployment,
  address: string,
  answer: PolarisPethResponse | PethRefusal | null,
  tx?: string | string[] | null,
): MapViewState {
  if (answer == null) return { kind: "unread" };
  if (isPethRefusal(answer)) return { kind: "refused", refusal: answer };
  return { kind: "ok", model: buildRailModel(answer, pethRailContext(d, address), { tx: railTxFromParam(tx) }) };
}

/** The pETH event page's map (ui-jobs 947): `tx` on the account's answer.
 *  No answer, or a model that throws, gives the map's "unread" line, as the
 *  Liquity V2 event map's loader does. */
export function pethEventMapState(
  d: PolarisDeployment,
  address: string,
  answer: PolarisPethResponse | null,
  tx: string,
): RailEventMapState {
  if (answer == null) return { kind: "unread" };
  try {
    return { kind: "ok", model: buildRailModel(answer, pethRailContext(d, address), { tx }) };
  } catch (err) {
    console.error("polaris event map failed:", err);
    return { kind: "unread" };
  }
}
