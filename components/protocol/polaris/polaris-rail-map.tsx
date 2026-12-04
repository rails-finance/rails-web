"use client";

// The Polaris rail map (ui-jobs 938): the shared rail map
// (components/shared/rail-map/rail-map.tsx) drawn for the Polaris family
// (lib/polaris/rail-map-family.ts) on the address's model
// (lib/polaris/rail-map.ts). `?market=<key>` opens that market's map in a panel over the overview.

import { RailMap } from "@/components/shared/rail-map/rail-map";
import { POLARIS_RAIL } from "@/lib/polaris/rail-map-family";
import type { RailModel } from "@/lib/polaris/rail-map";

export function PolarisRailMap({ model, address }: { model: RailModel; address?: string }) {
  return <RailMap family={POLARIS_RAIL} model={model} address={address} />;
}
