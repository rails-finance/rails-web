// The Polaris map page's state from its answer (ui-jobs 938), on the server:
// the page reads it, and scripts/test renders the view from it, so a test
// builds the model the page builds, through the same context. `tx` is the
// page's `?tx=` (ui-jobs 940).

import { buildRailModel, railTxFromParam } from "@/lib/polaris/rail-map";
import { pethRailContext } from "@/lib/polaris/peth-map-context";
import { isPethRefusal, type PethRefusal } from "@/lib/polaris/peth-page-data-shared";
import type { PolarisPethResponse } from "@/lib/sources/api/polaris-peth";
import type { MapViewState } from "@/app/(app)/sepolia/polaris/map/[address]/map-view";

export function railMapState(
  address: string,
  answer: PolarisPethResponse | PethRefusal | null,
  tx?: string | string[] | null,
): MapViewState {
  if (answer == null) return { kind: "unread" };
  if (isPethRefusal(answer)) return { kind: "refused", refusal: answer };
  return { kind: "ok", model: buildRailModel(answer, pethRailContext(address), { tx: railTxFromParam(tx) }) };
}
