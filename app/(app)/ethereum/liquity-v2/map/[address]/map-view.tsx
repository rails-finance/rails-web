"use client";

// How one address used Liquity V2 (ui-jobs 875): the wallet heading and its
// trail (H13; "Liquity V2 map" the protocol menu's first row, ticked here),
// then the rail map (components/shared/rail-map/rail-map.tsx, the Liquity V2
// family) in the family panel's frame, on the model the server built
// (lib/liquity-v2/rail-map.ts). `?branch=<key>` opens a branch's map in a panel over it (ui-jobs 965);
// `?tx=<hash>` draws one transaction's. `one` draws the one map mock in the
// map's place (ui-jobs 997, `?one=1`).

import { Suspense } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { liquityV2Trail } from "@/components/protocol/liquity/liquity-v2-trail";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import type { RailModel } from "@/lib/shared/rail-map/types";
import { LIQUITY_V2_RAIL } from "@/lib/liquity-v2/rail-map";
import type { LiquityMockParty } from "@/lib/liquity-v2/rail-one-map";
import { liquityV2MapHref } from "@/lib/liquity-v2/map-routes";
import { LiquityOneMap } from "@/components/protocol/liquity/liquity-one-map";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the rail map's pop-ups (RailMap), which hold their receipts";

export type LiquityMapViewState = { kind: "ok"; model: RailModel } | { kind: "unread" };

export default function LiquityMapView({
  address,
  state,
  one,
}: {
  address: string;
  state: LiquityMapViewState;
  /** The one map mock: its fixture's unserved parties, and the fixture's
   *  name where it reads one. */
  one?: { mock: LiquityMockParty[]; fixture: string | null };
}) {
  const registry = useReceiptRegistry();
  return (
    <div className="py-8 space-y-6" data-liquity-map-page="">
      <DetailTopRow
        session="liquity-v2"
        wallet={address}
        owner={{ wallet: address, pending: false, trail: liquityV2Trail(address) }}
        // The recency alone over the map (ui-jobs 961).
        showPrices={false}
        tools={false}
      />
      {state.kind === "unread" && (
        <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
      )}
      {state.kind === "ok" && (
        <ProvReceiptsScope registry={registry}>
          <section
            data-liquity-map=""
            data-prov-scope="liquity-map"
            data-anatomy="O12·liquity-v2"
            className="space-y-2"
          >
            {state.model.gap != null && (
              <p className="text-sm leading-relaxed text-rb-500" data-liquity-map-gap={state.model.gap}>
                {railGapLine(state.model.gap)}
              </p>
            )}
            {one ? (
              <>
                {one.fixture && (
                  <p className="text-sm text-rb-500" data-one-fixture={one.fixture}>
                    Fixture data ({one.fixture}): made-up rows, to show the one map.
                  </p>
                )}
                <LiquityOneMap model={state.model} mock={one.mock} closeHref={liquityV2MapHref(address)} />
              </>
            ) : (
              <Suspense fallback={null}>
                {/* A new transaction is a new map: its pop-up closes. */}
                <RailMap
                  key={state.model.tx?.hash ?? "all"}
                  family={LIQUITY_V2_RAIL}
                  model={state.model}
                  address={address}
                />
              </Suspense>
            )}
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
