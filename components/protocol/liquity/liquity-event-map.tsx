"use client";

// A Liquity V2 event page's rail map (ui-jobs 947): the shared event map
// (components/shared/rail-map/rail-event-map.tsx) in the Liquity V2 family,
// on the model the server built from the rail answer's one transaction
// (`liquity-event-map-load.tsx`). Its links open the one map with the
// transaction marked (ui-jobs 997); where the rows read do not hold it, on
// the page's branch.

import { RailEventMap, type RailEventMapState } from "@/components/shared/rail-map/rail-event-map";
import { LIQUITY_V2_RAIL } from "@/lib/liquity-v2/rail-map";
import { liquityV2MapHref } from "@/lib/liquity-v2/map-routes";
import { LIQUITY_V2_MAP_TITLE } from "@/components/protocol/liquity/liquity-v2-trail";

export function LiquityEventMap({
  state,
  tx,
  address,
  branch,
}: {
  state: RailEventMapState;
  tx: string;
  address: string;
  /** The page's branch key ("reth"). */
  branch: string | null;
}) {
  return (
    <RailEventMap
      family={LIQUITY_V2_RAIL}
      state={state}
      tx={tx}
      address={address}
      mapPath={liquityV2MapHref(address)}
      title={LIQUITY_V2_MAP_TITLE}
      preferred={branch}
      openHref={
        state.kind === "ok" && state.model.tx
          ? `${liquityV2MapHref(address)}?tx=${tx}`
          : `${liquityV2MapHref(address)}${branch ? `?focus=${branch}` : ""}`
      }
    />
  );
}
