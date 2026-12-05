"use client";

// How one address used Morpho on Ethereum (ui-jobs 963): the wallet heading
// and its trail (H13; "Morpho map" the protocol menu's first row, ticked
// here), then the rail map (components/shared/rail-map/rail-map.tsx, the
// Morpho family over the markets and vaults the server listed) on the model
// the server built (lib/morpho/rail-map.ts). `?market=<key>` opens a
// market's or a vault's map; `?tx=<hash>` draws one transaction's.

import { Suspense, useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { morphoTrail } from "@/components/protocol/morpho/morpho-trail";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import type { RailFamily } from "@/lib/shared/rail-map/family";
import type { RailModel } from "@/lib/shared/rail-map/types";
import { morphoRailFamily } from "@/lib/morpho/rail-map-family";
import type { MorphoRailGroup } from "@/lib/morpho/rail-map-layout";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the rail map's pop-ups (RailMap), which hold their receipts";

export type MorphoMapViewState = { kind: "ok"; model: RailModel; groups: MorphoRailGroup[] } | { kind: "unread" };

/** The line over a fixture's map (lib/morpho/rail-map-fixture.ts). */
export const MORPHO_FIXTURE_BANNER =
  "Fixture data: this account is made up, to show the map before Rails serves Morpho’s history.";

export default function MorphoMapView({
  address,
  state,
  fixture = false,
}: {
  address: string;
  state: MorphoMapViewState;
  /** The answer is a fixture's: the page says so. */
  fixture?: boolean;
}) {
  const registry = useReceiptRegistry();
  const groups = state.kind === "ok" ? state.groups : null;
  // One family object per groups list: the map keys its colours by it.
  const family = useMemo(() => (groups ? (morphoRailFamily(groups) as unknown as RailFamily) : null), [groups]);
  // A route outside the markets the address used (As liquidator).
  const outsideUsed =
    state.kind === "ok" && Object.values(state.model.routes).some((r) => r.market == null && r.state === "used");
  return (
    <div className="py-8 space-y-6" data-morpho-map-page="">
      <DetailTopRow
        session="morpho"
        wallet={address}
        owner={{ wallet: address, pending: false, trail: morphoTrail(address) }}
        // The recency alone over the map (ui-jobs 961).
        showPrices={false}
        tools={false}
      />
      {fixture && (
        <p
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          role="note"
          data-morpho-map-fixture=""
        >
          {MORPHO_FIXTURE_BANNER}
        </p>
      )}
      {state.kind === "unread" && (
        <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
      )}
      {state.kind === "ok" && family && (
        <ProvReceiptsScope registry={registry}>
          <section data-morpho-map="" data-prov-scope="morpho-map" data-anatomy="O12·morpho" className="space-y-2">
            {state.model.gap != null && (
              <p className="text-sm leading-relaxed text-rb-500" data-morpho-map-gap={state.model.gap}>
                {railGapLine(state.model.gap)}
              </p>
            )}
            {state.model.gap == null && state.groups.length === 0 && !outsideUsed && (
              <p className="text-sm leading-relaxed text-rb-500" data-morpho-map-empty="">
                This address has no Morpho market or vault on Ethereum in Rails’ index.
              </p>
            )}
            {/* A gap with no market or vault to draw: the line alone. */}
            {!(state.model.gap != null && state.groups.length === 0) && (
              <Suspense fallback={null}>
                {/* A new transaction is a new map: its pop-up closes. */}
                <RailMap key={state.model.tx?.hash ?? "all"} family={family} model={state.model} address={address} />
              </Suspense>
            )}
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
