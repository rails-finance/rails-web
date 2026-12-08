"use client";

// How one address used Liquity V2 (ui-jobs 875): the wallet heading and its
// trail (H13; "Liquity V2 map" the protocol menu's first row, ticked here),
// then the one map (components/protocol/liquity/liquity-one-map.tsx, ui-jobs
// 997) on the model the server built (lib/liquity-v2/rail-map.ts), with
// `?tx=`'s routes lit under the transaction's strip (O13.5).

import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { liquityV2Trail } from "@/components/protocol/liquity/liquity-v2-trail";
import { TxStrip } from "@/components/shared/rail-map/rail-map";
import { liquityV2MapHref } from "@/lib/liquity-v2/map-routes";
import { LiquityOneMap } from "@/components/protocol/liquity/liquity-one-map";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import type { RailModel } from "@/lib/shared/rail-map/types";
import type { LiquityMapMark } from "@/lib/liquity-v2/rail-map-page";
import type { LiquityOneHolder, LiquityUnservedParty } from "@/lib/liquity-v2/rail-one-map";
import { walletHref } from "@/lib/wallet/wallet-filters";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the one map's sheets (RailOneMap), which hold their receipts";

export type LiquityMapViewState = { kind: "ok"; model: RailModel } | { kind: "unread" };

export default function LiquityMapView({
  address,
  state,
  mark = { focus: null, marked: [], tx: null, notice: null },
  unserved = [],
  fixture = null,
  holder = "oblong",
}: {
  address: string;
  state: LiquityMapViewState;
  /** What `?tx=` and `?focus=` mark (`liquityMapMark`). */
  mark?: LiquityMapMark;
  /** A fixture's third parties the answer does not serve yet. */
  unserved?: LiquityUnservedParty[];
  /** The fixture's name, where the page reads one. */
  fixture?: string | null;
  /** The address's station's shape (`?holder=`, a preview or local dev). */
  holder?: LiquityOneHolder;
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
                Fixture data ({fixture}); the rows are made up.
              </p>
            )}
            <LiquityOneMap
              model={state.model}
              unserved={unserved}
              holder={holder}
              focus={mark.focus}
              marked={mark.marked}
              strip={
                mark.tx ? (
                  <TxStrip
                    tx={mark.tx}
                    clearHref={`${liquityV2MapHref(address)}${fixture ? `?fixture=${fixture}` : ""}`}
                    chainId={1}
                    zapLine={null}
                  />
                ) : mark.notice ? (
                  <p className="text-rb-500" data-rail-tx-notice="">
                    {mark.notice}
                  </p>
                ) : undefined
              }
              closeHref={walletHref(address, "liquity-v2")}
            />
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
