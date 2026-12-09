// The Aave V3 map from a saved read, rendered on the server by
// aave-v3-rail-map.render.mjs. A .tsx file, so the view reads the module
// instances the page does. `AaveRailPageTree` is the map page as the page
// builds it (lib/aave-v3/rail-map-page.ts `aaveOneState`), the one map
// (ui-jobs 998); `AaveRailFamilyTree` is the family's rail map
// (components/shared/rail-map/rail-map.tsx) with its overview and reserve
// views, on the model `aaveFamilyMapState` builds, which Aave V4's maps share.
import type { ReactNode } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MapView from "@/app/(map)/ethereum/aave-v3/map/[address]/map-view";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { aaveV3MapHref } from "@/lib/aave-v3/map-routes";
import { aaveFamilyMapState, aaveOneState } from "@/lib/aave-v3/rail-map-page";
import { AAVE_V3_RAIL } from "@/lib/aave-v3/rail-map-layout";
import { V3_SYMBOL_BY_ADDR } from "@/lib/aave-v3/asset-catalog";
import { aaveRailFamily } from "@/lib/aave-v3/rail-map-family";
import type { AaveRailRead } from "@/lib/aave-v3/rail-map-load";

function Contexts({ address, search, children }: { address: string; search: URLSearchParams; children: ReactNode }) {
  // The wallet heading's address menu reads the app router.
  const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={aaveV3MapHref(address)}>
        <SearchParamsContext.Provider value={search as never}>{children}</SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}

export function AaveRailPageTree({
  address,
  read,
  tx,
  fixture,
}: {
  address: string;
  read: AaveRailRead | null;
  /** The page's `?tx=`. */
  tx?: string;
  /** The page's `?fixture=`. */
  fixture?: string;
}) {
  return (
    <Contexts address={address} search={new URLSearchParams(tx ? { tx } : {})}>
      <MapView address={address} state={aaveOneState(address, read, tx)} fixture={fixture ?? null} />
    </Contexts>
  );
}

export function AaveRailFamilyTree({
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
  // The family's rail map on Aave V3's deployment: the code Aave V4's
  // map pages draw through (`aaveFamilyMapState`).
  const state = aaveFamilyMapState(address, read, tx, {
    deployment: AAVE_V3_RAIL,
    symbolByAddr: V3_SYMBOL_BY_ADDR,
    positionHref: (a, m) => `/ethereum/aave-v3/${a}${m === "core" ? "" : `?market=${m}`}`,
  });
  return (
    <Contexts address={address} search={new URLSearchParams(reserve ? { reserve } : {})}>
      {state.kind === "ok" && (
        <section data-aave-map="" data-prov-scope="aave-map">
          <RailMap family={aaveRailFamily(state.reserves)} model={state.model} address={address} />
        </section>
      )}
    </Contexts>
  );
}
