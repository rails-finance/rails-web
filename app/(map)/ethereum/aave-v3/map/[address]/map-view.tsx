"use client";

// How one address used Aave V3 on Ethereum (ui-jobs 963): the one map
// (ui-jobs 998) as an Aave V3 family map page draws it
// (components/protocol/aave-v3/aave-one-map-page.tsx), taking the whole page.

import { AaveOneMapPage } from "@/components/protocol/aave-v3/aave-one-map-page";
import { aaveV3MapHref } from "@/lib/aave-v3/map-routes";
import type { AaveOneMapPageState } from "@/lib/aave-v3/rail-map-page";

// check:prov reads this.
const PROV_EXEMPT = "the page draws AaveOneMapPage, which holds the map's receipts in its own scope";

export default function AaveMapView({
  address,
  state,
  focus = null,
  lit,
  fixture = null,
}: {
  address: string;
  state: AaveOneMapPageState;
  focus?: string | null;
  lit?: readonly string[];
  fixture?: string | null;
}) {
  return (
    <AaveOneMapPage
      address={address}
      state={state}
      session="aave-v3"
      clearHref={`${aaveV3MapHref(address)}${fixture ? `?fixture=${fixture}` : ""}`}
      focus={focus}
      lit={lit}
      fixture={fixture}
    />
  );
}
