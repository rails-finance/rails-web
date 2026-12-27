"use client";

// How one address used Polaris (ui-jobs 931): the wallet heading and its
// trail (H13; ui-jobs 944), "Polaris map" the trail's last crumb and the
// protocol menu's ticked row, the recency alone in the row under it (ui-jobs
// 961), then the rail map (ui-jobs 938,
// components/protocol/polaris/polaris-rail-map.tsx) in the family panel's
// frame, on the model the server built (lib/polaris/rail-map.ts). Each
// route's pop-up links to the account's timeline filtered to the route's
// transactions, and each of them to its map (`?tx=`, ui-jobs 940).

import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import { Suspense } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { PolarisRailMap } from "@/components/protocol/polaris/polaris-rail-map";
import { polarisTrail } from "@/components/protocol/polaris/polaris-trail";
import { polarisOwnerMenuItems } from "@/components/protocol/polaris/polaris-owner-menu";
import { railGapLine, type RailModel } from "@/lib/polaris/rail-map";
import type { PethRefusal } from "@/lib/polaris/peth-page-data-shared";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the rail map's pop-ups (PolarisRailMap), which hold their receipts";

export type MapViewState =
  | { kind: "ok"; model: RailModel }
  | { kind: "refused"; refusal: PethRefusal }
  | { kind: "unread" };

export default function MapView({ address, state }: { address: string; state: MapViewState }) {
  const deployment = usePolarisDeployment();
  const registry = useReceiptRegistry();
  return (
    <div className="py-8 space-y-6" data-polaris-map-page="">
      <DetailTopRow
        session={deployment.session}
        wallet={address}
        owner={{
          wallet: address,
          pending: false,
          trail: polarisTrail(deployment, address),
          // The pETH account, reachable when the summary read fails.
          menuItems: polarisOwnerMenuItems(deployment, address, undefined, true, false),
        }}
        // The recency alone over the map (ui-jobs 961).
        showPrices={false}
        tools={false}
      />
      {state.kind === "refused" && (
        <p className="text-sm text-rb-500" data-polaris-map-refused={state.refusal.code ?? state.refusal.status}>
          {/contract|protocol/i.test(`${state.refusal.code ?? ""} ${state.refusal.reason ?? ""}`)
            ? "This address is a Polaris contract, so it has no map."
            : state.refusal.reason
              ? `The index refused this address: ${state.refusal.reason}`
              : "The index refused this address."}
        </p>
      )}
      {state.kind === "unread" && (
        <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
      )}
      {state.kind === "ok" && (
        <ProvReceiptsScope registry={registry}>
          <section data-polaris-map="" data-prov-scope="polaris-map" data-anatomy="O12·polaris" className="space-y-2">
            {state.model.gap != null && (
              <p className="text-sm leading-relaxed text-rb-500" data-polaris-map-gap={state.model.gap}>
                {railGapLine(state.model.gap)}
              </p>
            )}
            <Suspense fallback={null}>
              {/* A new transaction is a new map: its pop-up closes. */}
              <PolarisRailMap key={state.model.tx?.hash ?? "all"} model={state.model} address={address} />
            </Suspense>
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
