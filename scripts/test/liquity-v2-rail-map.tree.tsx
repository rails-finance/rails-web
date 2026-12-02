// The Liquity V2 map page's view from a saved answer, built as the page
// builds it (lib/liquity-v2/rail-map-page.ts): rendered on the server by
// liquity-v2-rail-map.render.mjs. A .tsx file, so the view reads the module
// instances the page does.
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MapView from "@/app/(app)/ethereum/liquity-v2/map/[address]/map-view";
import { liquityV2MapHref } from "@/lib/liquity-v2/map-routes";
import { liquityMapState } from "@/lib/liquity-v2/rail-map-page";
import type { LiquityRailAnswer } from "@/lib/liquity-v2/rail-map";

export function LiquityRailPageTree({
  address,
  answer,
  tx,
  branch,
}: {
  address: string;
  answer: LiquityRailAnswer | null;
  /** The page's `?tx=`. */
  tx?: string;
  /** The page's `?branch=`, a branch's map. */
  branch?: string;
}) {
  const search = new URLSearchParams(branch ? { branch } : {});
  // The wallet heading's address menu reads the app router.
  const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={liquityV2MapHref(address)}>
        <SearchParamsContext.Provider value={search as never}>
          <MapView address={address} state={liquityMapState(address, answer, tx)} />
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}
