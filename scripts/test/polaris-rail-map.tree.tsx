// The Polaris map page's view from a saved answer, built as the page builds
// it (lib/polaris/rail-map-page.ts, through pethRailContext): rendered on the
// server by polaris-rail-map.render.mjs. A .tsx file, so the view and its
// receipts read the module instances the page does.
import { PolarisDeploymentProvider } from "@/components/protocol/polaris/polaris-deployment";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MapView from "@/app/(app)/sepolia/polaris/map/[address]/map-view";
import { polarisMapHref } from "@/lib/polaris/routes";
import { railMapState } from "@/lib/polaris/rail-map-page";
import type { PolarisPethResponse } from "@/lib/sources/api/polaris-peth";
import type { PethRefusal } from "@/lib/polaris/peth-page-data-shared";

export function RailPageTree({
  address,
  answer,
  tx,
  market,
}: {
  address: string;
  answer: PolarisPethResponse | PethRefusal | null;
  /** The page's `?tx=` (ui-jobs 940). */
  tx?: string;
  /** The page's `?market=`, a market's map. */
  market?: string;
}) {
  const search = new URLSearchParams(market ? { market } : {});
  // The wallet heading's address menu reads the app router (ui-jobs 944).
  const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={polarisMapHref(POLARIS_2026_08, address)}>
        <SearchParamsContext.Provider value={search as never}>
          <PolarisDeploymentProvider apiId={POLARIS_2026_08.apiId}>
            <MapView address={address} state={railMapState(POLARIS_2026_08, address, answer, tx)} />
          </PolarisDeploymentProvider>
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}
