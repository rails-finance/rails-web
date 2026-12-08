"use client";

// How one address used Liquity V2 (ui-jobs 875): the wallet heading and its
// trail (H13; "Liquity V2 map" the protocol menu's first row, ticked here),
// then the one map (components/protocol/liquity/liquity-one-map.tsx, ui-jobs
// 997) on the model the server built (lib/liquity-v2/rail-map.ts).

import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { liquityV2Trail } from "@/components/protocol/liquity/liquity-v2-trail";
import { LiquityOneMap } from "@/components/protocol/liquity/liquity-one-map";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import type { RailModel } from "@/lib/shared/rail-map/types";
import type { LiquityUnservedParty } from "@/lib/liquity-v2/rail-one-map";
import { walletHref } from "@/lib/wallet/wallet-filters";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the one map's sheets (RailOneMap), which hold their receipts";

export type LiquityMapViewState = { kind: "ok"; model: RailModel } | { kind: "unread" };

export default function LiquityMapView({
  address,
  state,
  focus = null,
  unserved = [],
  fixture = null,
}: {
  address: string;
  state: LiquityMapViewState;
  /** The branch the page's `?tx=` touched. */
  focus?: string | null;
  /** A fixture's third parties the answer does not serve yet. */
  unserved?: LiquityUnservedParty[];
  /** The fixture's name, where the page reads one. */
  fixture?: string | null;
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
            {fixture && (
              <p className="text-sm text-rb-500" data-one-fixture={fixture}>
                Fixture data ({fixture}): made-up rows.
              </p>
            )}
            <LiquityOneMap
              model={state.model}
              unserved={unserved}
              focus={focus}
              closeHref={walletHref(address, "liquity-v2")}
            />
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
