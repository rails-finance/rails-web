// The Compound V3 family map page's view (compound-v3-rail-map.family-view.tsx,
// the page before the one map) from a saved read, built as that page built
// it (lib/compound-v3/rail-map-page.ts): rendered on the server by
// compound-v3-rail-map.render.mjs, compound-v3-base-rail-map.render.mjs and
// compound-v3-arbitrum-rail-map.render.mjs. A .tsx file, so the view reads the
// module instances the page does. Base's and Arbitrum's maps render inside the
// chain their layout provides (app/(app)/base/layout.tsx,
// app/(app)/arbitrum/layout.tsx), as the page does.
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MapView from "./compound-v3-rail-map.family-view";
import { compoundV3MapHref } from "@/lib/compound-v3/map-routes";
import { compoundV3MapState } from "@/lib/compound-v3/rail-map-page";
import { compoundV3RailSetting } from "@/lib/compound-v3/rail-map-family";
import type { CompoundRailRead } from "@/lib/compound-v3/rail-map-fixture";
import { ChainProvider } from "@/lib/shared/chain-context";
import { ARBITRUM_CHAIN_ID, BASE_CHAIN_ID } from "@/lib/shared/chains";

export function CompoundV3RailPageTree({
  address,
  read,
  tx,
  market,
  fixture,
  chain = "ethereum",
}: {
  address: string;
  read: CompoundRailRead | null;
  /** The page's `?tx=`. */
  tx?: string;
  /** The page's `?market=`, a market's map. */
  market?: string;
  /** The read is a fixture's. */
  fixture?: boolean;
  /** The deployment: Ethereum's map, Base's or Arbitrum's. */
  chain?: "ethereum" | "base" | "arbitrum";
}) {
  const search = new URLSearchParams(market ? { market } : {});
  // The wallet heading's address menu reads the app router.
  const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
  const tree = (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={compoundV3MapHref(address, chain)}>
        <SearchParamsContext.Provider value={search as never}>
          <MapView
            address={address}
            state={compoundV3MapState(address, read, tx, compoundV3RailSetting(chain))}
            fixture={fixture}
            chain={chain}
          />
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
  if (chain === "base") return <ChainProvider chainId={BASE_CHAIN_ID}>{tree}</ChainProvider>;
  return chain === "arbitrum" ? <ChainProvider chainId={ARBITRUM_CHAIN_ID}>{tree}</ChainProvider> : tree;
}
