"use client";

// How one address used Polaris (ui-jobs 931): the wallet heading and its
// trail (H13; ui-jobs 944), "Polaris map" the trail's last crumb and the
// protocol menu's ticked row, then the rail map (ui-jobs 938,
// components/protocol/polaris/polaris-rail-map.tsx) in the family panel's
// frame, on the model the server built (lib/polaris/rail-map.ts). Each
// route's pop-up links to the account's timeline filtered to the route's
// transactions, and each of them to its map (`?tx=`, ui-jobs 940).

import { Suspense } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { PolarisRailMap } from "@/components/protocol/polaris/polaris-rail-map";
import { polarisTrail } from "@/components/protocol/polaris/polaris-trail";
import { polarisOwnerMenuItems } from "@/components/protocol/polaris/polaris-owner-menu";
import { CARD_PAD_X, SECTION_HEADING } from "@/lib/shared/ui-grammar";
import { railGapLine, type RailModel } from "@/lib/polaris/rail-map";
import { pethSpotStrip } from "@/lib/polaris/peth-strip";
import type { PethRefusal } from "@/lib/polaris/peth-page-data-shared";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the rail map's pop-ups (PolarisRailMap) and the heading's price strip (DetailTopRow), which hold their receipts";

export type MapViewState =
  | { kind: "ok"; model: RailModel }
  | { kind: "refused"; refusal: PethRefusal }
  | { kind: "unread" };

export default function MapView({
  address,
  state,
  spot = null,
}: {
  address: string;
  state: MapViewState;
  /** pETH at the curve's spot, from the answer's head read: the heading's
   *  price strip, as on the pETH account page. */
  spot?: { raw: string; block: string | null } | null;
}) {
  const registry = useReceiptRegistry();
  return (
    <div className="py-8 space-y-6" data-polaris-map-page="">
      <DetailTopRow
        session="polaris"
        wallet={address}
        owner={{
          wallet: address,
          pending: false,
          trail: polarisTrail(address),
          // The pETH account, reachable when the summary read fails.
          menuItems: polarisOwnerMenuItems(address, undefined, true, false),
        }}
        assets={pethSpotStrip(spot ? BigInt(spot.raw.split(".")[0] || "0") : null, spot?.block ?? null)}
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
          <section
            className={`rounded-2xl bg-raised ${CARD_PAD_X} py-4`}
            data-polaris-map=""
            data-prov-scope="polaris-map"
            data-anatomy="O12·polaris"
            aria-labelledby="polaris-map-heading"
          >
            <h2 id="polaris-map-heading" className={`${SECTION_HEADING} text-rb-500`}>
              Polaris map
            </h2>
            {state.model.gap != null && (
              <p className="mt-1 text-sm leading-relaxed text-rb-500" data-polaris-map-gap={state.model.gap}>
                {railGapLine(state.model.gap)}
              </p>
            )}
            <div className="mt-2">
              <Suspense fallback={null}>
                {/* A new transaction is a new map: its pop-up closes. */}
                <PolarisRailMap key={state.model.tx?.hash ?? "all"} model={state.model} address={address} />
              </Suspense>
            </div>
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
