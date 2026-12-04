// The Aave V3 map page's view from a saved read, built as the page builds
// it (lib/aave-v3/rail-map-page.ts): rendered on the server by
// aave-v3-rail-map.render.mjs. A .tsx file, so the view reads the module
// instances the page does.
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MapView from "@/app/(app)/ethereum/aave-v3/map/[address]/map-view";
import { aaveV3MapHref } from "@/lib/aave-v3/map-routes";
import { aaveMapState } from "@/lib/aave-v3/rail-map-page";
import type { AaveRailRead } from "@/lib/aave-v3/rail-map-load";

export function AaveRailPageTree({
  address,
  read,
  tx,
  reserve,
}: {
  address: string;
  read: AaveRailRead | null;
  /** The page's `?tx=`. */
  tx?: string;
  /** The page's `?reserve=`, a reserve's map. */
  reserve?: string;
}) {
  const search = new URLSearchParams(reserve ? { reserve } : {});
  // The wallet heading's address menu reads the app router.
  const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={aaveV3MapHref(address)}>
        <SearchParamsContext.Provider value={search as never}>
          <MapView address={address} state={aaveMapState(address, read, tx)} />
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}
