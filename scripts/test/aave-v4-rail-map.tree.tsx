// The Aave V4 map page's view from a saved read, built as the page builds
// it (lib/aave-v4/rail-map-page.ts): rendered on the server by
// aave-v4-rail-map.render.mjs. A .tsx file, so the view reads the module
// instances the page does. Base's map renders inside the chain Base's
// layout provides (app/(app)/base/layout.tsx), as the page does.
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MapView from "@/components/protocol/aave-v4/aave-v4-map-view";
import { aaveV4MapHref } from "@/lib/aave-v4/map-routes";
import { aaveV4MapState } from "@/lib/aave-v4/rail-map-page";
import { aaveV4RailSetting } from "@/lib/aave-v4/rail-map-family";
import type { AaveV4RailRead } from "@/lib/aave-v4/rail-map-fixture";
import { ChainProvider } from "@/lib/shared/chain-context";
import { BASE_CHAIN_ID } from "@/lib/shared/chains";

export function AaveV4RailPageTree({
  address,
  read,
  tx,
  reserve,
  fixture,
  chain = "ethereum",
}: {
  address: string;
  read: AaveV4RailRead | null;
  /** The page's `?tx=`. */
  tx?: string;
  /** The page's `?reserve=`, a reserve's map. */
  reserve?: string;
  /** The read is a fixture's. */
  fixture?: boolean;
  /** The deployment: Ethereum's map or Base's. */
  chain?: "ethereum" | "base";
}) {
  const search = new URLSearchParams(reserve ? { reserve } : {});
  // The wallet heading's address menu reads the app router.
  const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
  const tree = (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={aaveV4MapHref(address, chain)}>
        <SearchParamsContext.Provider value={search as never}>
          <MapView
            address={address}
            state={aaveV4MapState(address, read, tx, aaveV4RailSetting(chain))}
            fixture={fixture}
            chain={chain}
          />
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
  return chain === "base" ? <ChainProvider chainId={BASE_CHAIN_ID}>{tree}</ChainProvider> : tree;
}
