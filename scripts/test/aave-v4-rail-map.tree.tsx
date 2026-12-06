// The Aave V4 map page's view from a saved read, built as the page builds
// it (lib/aave-v4/rail-map-page.ts): rendered on the server by
// aave-v4-rail-map.render.mjs. A .tsx file, so the view reads the module
// instances the page does.
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MapView from "@/app/(app)/ethereum/aave-v4/map/[address]/map-view";
import { aaveV4MapHref } from "@/lib/aave-v4/map-routes";
import { aaveV4MapState } from "@/lib/aave-v4/rail-map-page";
import type { AaveV4RailRead } from "@/lib/aave-v4/rail-map-fixture";

export function AaveV4RailPageTree({
  address,
  read,
  tx,
  reserve,
  fixture,
}: {
  address: string;
  read: AaveV4RailRead | null;
  /** The page's `?tx=`. */
  tx?: string;
  /** The page's `?reserve=`, a reserve's map. */
  reserve?: string;
  /** The read is a fixture's. */
  fixture?: boolean;
}) {
  const search = new URLSearchParams(reserve ? { reserve } : {});
  // The wallet heading's address menu reads the app router.
  const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={aaveV4MapHref(address)}>
        <SearchParamsContext.Provider value={search as never}>
          <MapView address={address} state={aaveV4MapState(address, read, tx)} fixture={fixture} />
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}
