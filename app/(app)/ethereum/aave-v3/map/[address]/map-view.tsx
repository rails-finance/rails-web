"use client";

// How one address used Aave V3 on Ethereum (ui-jobs 963): the wallet heading
// and its trail (H13; "Aave V3 map" the protocol menu's first row, ticked
// here), then the rail map (components/shared/rail-map/rail-map.tsx, the Aave
// V3 family over the reserves the server listed) on the model the server
// built (lib/aave-v3/rail-map.ts). `?reserve=<key>` opens a reserve's map;
// `?tx=<hash>` draws one transaction's.

import { Suspense, useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { aaveV3Trail } from "@/components/protocol/aave-v3/aave-v3-trail";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import type { RailModel } from "@/lib/shared/rail-map/types";
import { aaveRailFamily } from "@/lib/aave-v3/rail-map-family";
import type { AaveRailReserve } from "@/lib/aave-v3/rail-map-layout";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the rail map's pop-ups (RailMap), which hold their receipts";

export type AaveMapViewState = { kind: "ok"; model: RailModel; reserves: AaveRailReserve[] } | { kind: "unread" };

export default function AaveMapView({ address, state }: { address: string; state: AaveMapViewState }) {
  const registry = useReceiptRegistry();
  const reserves = state.kind === "ok" ? state.reserves : null;
  // One family object per reserves list: the map keys its colours by it.
  const family = useMemo(() => (reserves ? aaveRailFamily(reserves) : null), [reserves]);
  return (
    <div className="py-8 space-y-6" data-aave-map-page="">
      <DetailTopRow
        session="aave-v3"
        wallet={address}
        owner={{ wallet: address, pending: false, trail: aaveV3Trail(address) }}
        // The recency alone over the map (ui-jobs 961).
        showPrices={false}
        tools={false}
      />
      {state.kind === "unread" && (
        <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
      )}
      {state.kind === "ok" && family && (
        <ProvReceiptsScope registry={registry}>
          <section data-aave-map="" data-prov-scope="aave-map" data-anatomy="O12·aave-v3" className="space-y-2">
            {state.model.gap != null && (
              <p className="text-sm leading-relaxed text-rb-500" data-aave-map-gap={state.model.gap}>
                {railGapLine(state.model.gap)}
              </p>
            )}
            <Suspense fallback={null}>
              {/* A new transaction is a new map: its pop-up closes. */}
              <RailMap key={state.model.tx?.hash ?? "all"} family={family} model={state.model} address={address} />
            </Suspense>
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
