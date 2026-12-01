// The Polaris map page's view from a saved answer, built as the page builds
// it (lib/polaris/rail-map-page.ts, through pethRailContext): rendered on the
// server by polaris-rail-map.render.mjs. A .tsx file, so the view and its
// receipts read the module instances the page does.
import MapView from "@/app/(app)/sepolia/polaris/map/[address]/map-view";
import { railMapState } from "@/lib/polaris/rail-map-page";
import type { PolarisPethResponse } from "@/lib/sources/api/polaris-peth";
import type { PethRefusal } from "@/lib/polaris/peth-page-data-shared";

export function RailPageTree({
  address,
  answer,
  tx,
}: {
  address: string;
  answer: PolarisPethResponse | PethRefusal | null;
  /** The page's `?tx=` (ui-jobs 940). */
  tx?: string;
}) {
  return <MapView address={address} state={railMapState(address, answer, tx)} />;
}
