// The Liquity V2 map from a saved answer, rendered on the server by
// liquity-v2-rail-map.render.mjs. A .tsx file, so the view reads the module
// instances the page does. `LiquityRailPageTree` is the map page as the page
// builds it (lib/liquity-v2/rail-map-page.ts), the one map (ui-jobs 997);
// `LiquityRailFamilyTree` is the family's rail map
// (components/shared/rail-map/rail-map.tsx) with its overview and branch
// views, which an event page's map draws.
import type { ReactNode } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MapView from "@/app/(map)/ethereum/liquity-v2/map/[address]/map-view";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { liquityV2MapHref } from "@/lib/liquity-v2/map-routes";
import { liquityMapState, type LiquityMapMark } from "@/lib/liquity-v2/rail-map-page";
import { LIQUITY_V2_RAIL, LIQUITY_V2_RAIL_CONFIG, type LiquityRailAnswer } from "@/lib/liquity-v2/rail-map";
import { Chosen } from "@/components/protocol/liquity/liquity-one-map";
import { liquityOneMapState, liquityOneMapView } from "@/lib/liquity-v2/rail-one-map";

/** One selection's sheet on the one map, as pressing it opens it. */
export function LiquityOneSheetTree({
  address,
  answer,
  sel,
}: {
  address: string;
  answer: LiquityRailAnswer;
  sel: string;
}) {
  const s = liquityMapState(address, answer);
  if (s.kind !== "ok") return null;
  const cfg = LIQUITY_V2_RAIL_CONFIG;
  const view = liquityOneMapView(cfg, liquityOneMapState(cfg, s.model));
  return (
    <Contexts address={address} search={new URLSearchParams()}>
      <Chosen sel={sel} model={s.model} view={view} />
    </Contexts>
  );
}

function Contexts({ address, search, children }: { address: string; search: URLSearchParams; children: ReactNode }) {
  // The wallet heading's address menu reads the app router.
  const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={liquityV2MapHref(address)}>
        <SearchParamsContext.Provider value={search as never}>{children}</SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}

export function LiquityRailPageTree({
  address,
  answer,
  tx,
  mark,
}: {
  address: string;
  answer: LiquityRailAnswer | null;
  /** The page's `?tx=`. */
  tx?: string;
  /** What the page marks for `?tx=` and `?focus=` (`liquityMapMark`, read
   *  before the render). */
  mark?: LiquityMapMark;
}) {
  return (
    <Contexts address={address} search={new URLSearchParams(tx ? { tx } : {})}>
      <MapView address={address} state={liquityMapState(address, answer)} mark={mark} />
    </Contexts>
  );
}

export function LiquityRailFamilyTree({
  address,
  answer,
  tx,
  branch,
}: {
  address: string;
  answer: LiquityRailAnswer | null;
  /** The map's `?tx=`. */
  tx?: string;
  /** The map's `?branch=`, a branch's view in a panel. */
  branch?: string;
}) {
  const state = liquityMapState(address, answer, tx);
  if (state.kind !== "ok") return null;
  return (
    <Contexts address={address} search={new URLSearchParams(branch ? { branch } : {})}>
      <RailMap family={LIQUITY_V2_RAIL} model={state.model} address={address} />
    </Contexts>
  );
}
