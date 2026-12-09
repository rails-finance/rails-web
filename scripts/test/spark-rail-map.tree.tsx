// The SparkLend map from a saved read, rendered on the server by
// spark-rail-map.render.mjs. A .tsx file, so the view reads the module
// instances the page does. `SparkRailPageTree` is the map page as the page
// builds it (lib/spark/rail-map-page.ts `sparkOneState`), the one map
// (ui-jobs 998); `SparkRailFamilyTree` is the family's rail map
// (components/shared/rail-map/rail-map.tsx) on the model `aaveFamilyMapState`
// builds on SparkLend's deployment.
import type { ReactNode } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MapView from "@/app/(map)/ethereum/spark/map/[address]/map-view";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { sparkMapHref } from "@/lib/spark/map-routes";
import { sparkOneState } from "@/lib/spark/rail-map-page";
import { aaveFamilyMapState } from "@/lib/aave-v3/rail-map-page";
import { SPARK_SYMBOL_BY_ADDR } from "@/lib/spark/asset-catalog";
import { SPARK_RAIL, sparkRailFamily } from "@/lib/spark/rail-map-family";
import type { AaveRailRead } from "@/lib/aave-v3/rail-map-load";

function Contexts({ address, search, children }: { address: string; search: URLSearchParams; children: ReactNode }) {
  const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={sparkMapHref(address)}>
        <SearchParamsContext.Provider value={search as never}>{children}</SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}

export function SparkRailPageTree({
  address,
  read,
  tx,
  fixture,
}: {
  address: string;
  read: AaveRailRead | null;
  /** The page's `?tx=`. */
  tx?: string;
  /** The read is a fixture's. */
  fixture?: boolean;
}) {
  return (
    <Contexts address={address} search={new URLSearchParams(tx ? { tx } : {})}>
      <MapView address={address} state={sparkOneState(address, read, tx)} fixture={fixture} />
    </Contexts>
  );
}

export function SparkRailFamilyTree({
  address,
  read,
  tx,
  reserve,
}: {
  address: string;
  read: AaveRailRead | null;
  /** The map's `?tx=`. */
  tx?: string;
  /** The map's `?reserve=`, a reserve's map. */
  reserve?: string;
}) {
  // The family's rail map on SparkLend's deployment, through the code Aave
  // V4's map pages draw (`aaveFamilyMapState`).
  const state = aaveFamilyMapState(address, read, tx, {
    deployment: SPARK_RAIL,
    symbolByAddr: SPARK_SYMBOL_BY_ADDR,
    positionHref: (a) => `/ethereum/spark/${a}`,
  });
  return (
    <Contexts address={address} search={new URLSearchParams(reserve ? { reserve } : {})}>
      {state.kind === "ok" && (
        <section data-spark-map="" data-prov-scope="spark-map">
          <RailMap family={sparkRailFamily(state.reserves)} model={state.model} address={address} />
        </section>
      )}
    </Contexts>
  );
}
