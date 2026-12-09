"use client";

// How one address used SparkLend on Ethereum (ui-jobs 963): the one map
// (ui-jobs 998) as an Aave V3 family map page draws it
// (components/protocol/aave-v3/aave-one-map-page.tsx), taking the whole page.

import { AaveOneMapPage } from "@/components/protocol/aave-v3/aave-one-map-page";
import { sparkMapHref } from "@/lib/spark/map-routes";
import type { AaveOneMapPageState } from "@/lib/aave-v3/rail-map-page";

/** The line over a fixture's map (lib/spark/rail-map-fixture.ts). */
const SPARK_FIXTURE_LINE =
  "Fixture data: this account is made up, to show the map before Rails serves SparkLend’s history.";

// check:prov reads this.
const PROV_EXEMPT = "the page draws AaveOneMapPage, which holds the map's receipts in its own scope";

export default function SparkMapView({
  address,
  state,
  focus = null,
  fixture = false,
}: {
  address: string;
  state: AaveOneMapPageState;
  focus?: string | null;
  /** The answer is a fixture's: the page says so. */
  fixture?: boolean;
}) {
  return (
    <AaveOneMapPage
      address={address}
      state={state}
      session="spark"
      clearHref={sparkMapHref(address)}
      focus={focus}
      fixture={fixture ? "made up" : null}
      fixtureLine={SPARK_FIXTURE_LINE}
    />
  );
}
