// The Compound V3 map page's view from a saved read, built as the page builds
// it (lib/compound-v3/rail-map-page.ts): rendered on the server by
// compound-v3-rail-map.render.mjs. A .tsx file, so the view reads the module
// instances the page does.
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MapView from "@/components/protocol/compound/compound-v3-map-view";
import { compoundV3MapHref } from "@/lib/compound-v3/map-routes";
import { compoundV3MapState } from "@/lib/compound-v3/rail-map-page";
import type { CompoundRailRead } from "@/lib/compound-v3/rail-map-fixture";

export function CompoundV3RailPageTree({
  address,
  read,
  tx,
  market,
  fixture,
}: {
  address: string;
  read: CompoundRailRead | null;
  /** The page's `?tx=`. */
  tx?: string;
  /** The page's `?market=`, a market's map. */
  market?: string;
  /** The read is a fixture's. */
  fixture?: boolean;
}) {
  const search = new URLSearchParams(market ? { market } : {});
  // The wallet heading's address menu reads the app router.
  const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={compoundV3MapHref(address)}>
        <SearchParamsContext.Provider value={search as never}>
          <MapView address={address} state={compoundV3MapState(address, read, tx)} fixture={fixture} />
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}
