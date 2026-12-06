// The SparkLend map page's view from a saved read, built as the page builds
// it (lib/spark/rail-map-page.ts): rendered on the server by
// spark-rail-map.render.mjs. A .tsx file, so the view reads the module
// instances the page does.
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MapView from "@/app/(app)/ethereum/spark/map/[address]/map-view";
import { sparkMapHref } from "@/lib/spark/map-routes";
import { sparkMapState } from "@/lib/spark/rail-map-page";
import type { AaveRailRead } from "@/lib/aave-v3/rail-map-load";

export function SparkRailPageTree({
  address,
  read,
  tx,
  reserve,
  fixture,
}: {
  address: string;
  read: AaveRailRead | null;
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
      <PathnameContext.Provider value={sparkMapHref(address)}>
        <SearchParamsContext.Provider value={search as never}>
          <MapView address={address} state={sparkMapState(address, read, tx)} fixture={fixture} />
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}
