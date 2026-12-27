"use client";

// A Polaris pETH event page's rail map (ui-jobs 947): the shared event map
// (components/shared/rail-map/rail-event-map.tsx) in the Polaris family, on
// the model the map page's `?tx=` view builds from the same account answer
// (lib/polaris/rail-map.ts `buildRailModel`).

import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import { RailEventMap, type RailEventMapState } from "@/components/shared/rail-map/rail-event-map";
import { POLARIS_RAIL } from "@/lib/polaris/rail-map-family";
import { polarisMapHref } from "@/lib/polaris/routes";

export function PolarisEventMap({ state, tx, address }: { state: RailEventMapState; tx: string; address: string }) {
  const deployment = usePolarisDeployment();
  return (
    <RailEventMap
      family={POLARIS_RAIL}
      state={state}
      tx={tx}
      address={address}
      mapPath={polarisMapHref(deployment, address)}
      title="Polaris map"
    />
  );
}
