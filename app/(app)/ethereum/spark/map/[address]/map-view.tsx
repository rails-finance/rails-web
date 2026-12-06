"use client";

// How one address used SparkLend on Ethereum (ui-jobs 963): the wallet
// heading and its trail (H13; "SparkLend map" the protocol menu's first row,
// ticked here), then the rail map (components/shared/rail-map/rail-map.tsx,
// the SparkLend family over the reserves the server listed) on the model the
// server built (lib/spark/rail-map.ts), as Aave V3's map page draws it.
// `?reserve=<key>` opens a reserve's map; `?tx=<hash>` draws one
// transaction's.

import { Suspense, useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { sparkTrail } from "@/components/protocol/spark/spark-trail";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import { sparkRailFamily } from "@/lib/spark/rail-map-family";
import type { AaveFamilyMapState } from "@/lib/aave-v3/rail-map-page";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the rail map's pop-ups (RailMap), which hold their receipts";

/** The line over a fixture's map (lib/spark/rail-map-fixture.ts). */
const SPARK_FIXTURE_BANNER =
  "Fixture data: this account is made up, to show the map before Rails serves SparkLend’s history.";

export default function SparkMapView({
  address,
  state,
  fixture = false,
}: {
  address: string;
  state: AaveFamilyMapState;
  /** The answer is a fixture's: the page says so. */
  fixture?: boolean;
}) {
  const registry = useReceiptRegistry();
  const reserves = state.kind === "ok" ? state.reserves : null;
  // One family object per reserves list: the map keys its colours by it.
  const family = useMemo(() => (reserves ? sparkRailFamily(reserves) : null), [reserves]);
  return (
    <div className="py-8 space-y-6" data-spark-map-page="">
      <DetailTopRow
        session="spark"
        wallet={address}
        owner={{ wallet: address, pending: false, trail: sparkTrail(address) }}
        // The recency alone over the map (ui-jobs 961).
        showPrices={false}
        tools={false}
      />
      {fixture && (
        <p
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          role="note"
          data-spark-map-fixture=""
        >
          {SPARK_FIXTURE_BANNER}
        </p>
      )}
      {state.kind === "unread" && (
        <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
      )}
      {state.kind === "ok" && family && (
        <ProvReceiptsScope registry={registry}>
          <section data-spark-map="" data-prov-scope="spark-map" data-anatomy="O12·spark" className="space-y-2">
            {state.model.gap != null && (
              <p className="text-sm leading-relaxed text-rb-500" data-spark-map-gap={state.model.gap}>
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
