// The Morpho map page's view from a saved answer, built as the page builds
// it (lib/morpho/rail-map-page.ts): rendered on the server by
// morpho-rail-map.render.mjs. A .tsx file, so the view reads the module
// instances the page does.
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MapView from "@/app/(app)/ethereum/morpho/map/[address]/map-view";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { morphoMapHref } from "@/lib/morpho/map-routes";
import { morphoMapState } from "@/lib/morpho/rail-map-page";
import type { MorphoRailAnswer } from "@/lib/morpho/rail-map-answer";

export function MorphoRailPageTree({
  address,
  answer,
  tx,
  market,
  fixture,
}: {
  address: string;
  answer: MorphoRailAnswer | null;
  /** The page's `?tx=`. */
  tx?: string;
  /** The page's `?market=`, a market's or a vault's map. */
  market?: string;
  /** The page's fixture context, which draws the banner. */
  fixture?: boolean;
}) {
  const search = new URLSearchParams(market ? { market } : {});
  // The wallet heading's address menu reads the app router.
  const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={morphoMapHref(address)}>
        <SearchParamsContext.Provider value={search as never}>
          <PageFixtureProvider value={fixture ? { name: address } : null}>
            <MapView address={address} state={morphoMapState(address, answer, tx)} />
          </PageFixtureProvider>
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}
