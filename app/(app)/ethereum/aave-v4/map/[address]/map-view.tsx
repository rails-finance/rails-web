"use client";

// How one address used Aave V4 on Ethereum (ui-jobs 963): the wallet
// heading and its trail (H13; "Aave V4 map" the protocol menu's first row,
// ticked here), then the rail map (components/shared/rail-map/rail-map.tsx,
// the Aave V4 family over the spokes and reserves the server listed) on the
// model the server built (lib/aave-v4/rail-map.ts), as the SparkLend and
// Aave V3 map pages draw it. Under the map, the block the answer's events
// are read through with its sentence on the event view, and what the
// answer does not count. `?reserve=<key>` opens a reserve's map; `?tx=<hash>`
// draws one transaction's.

import { Suspense, useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { aaveV4Trail } from "@/components/protocol/aave-v4/aave-v4-trail";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import { aaveV4RailFamily } from "@/lib/aave-v4/rail-map-family";
import type { AaveV4MapState } from "@/lib/aave-v4/rail-map-page";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the rail map's pop-ups (RailMap), which hold their receipts";

/** The line over a fixture's map (lib/aave-v4/rail-map-fixture.ts). */
const AAVE_V4_FIXTURE_BANNER =
  "Fixture data: this account is made up, to show the map before Rails serves Aave V4’s history.";

export default function AaveV4MapView({
  address,
  state,
  fixture = false,
}: {
  address: string;
  state: AaveV4MapState;
  /** The answer is a fixture's: the page says so. */
  fixture?: boolean;
}) {
  const registry = useReceiptRegistry();
  const ok = state.kind === "ok" ? state : null;
  const reserves = ok?.reserves ?? null;
  const markets = ok?.markets ?? null;
  // One family object per reserves list: the map keys its colours by it.
  const family = useMemo(() => (reserves && markets ? aaveV4RailFamily(reserves, markets) : null), [reserves, markets]);
  const reasons = ok?.notCounted.filter((x) => x.reason) ?? [];
  return (
    <div className="py-8 space-y-6" data-aave-v4-map-page="">
      <DetailTopRow
        session="aave-v4"
        wallet={address}
        owner={{ wallet: address, pending: false, chain: MAINNET_CHAIN_ID, trail: aaveV4Trail(address) }}
        // The recency alone over the map (ui-jobs 961).
        showPrices={false}
        tools={false}
      />
      {fixture && (
        <p
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          role="note"
          data-aave-v4-map-fixture=""
        >
          {AAVE_V4_FIXTURE_BANNER}
        </p>
      )}
      {state.kind === "unread" && (
        <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
      )}
      {ok && family && (
        <ProvReceiptsScope registry={registry}>
          <section data-aave-v4-map="" data-prov-scope="aave-v4-map" data-anatomy="O12·aave-v4" className="space-y-2">
            {ok.model.gap != null && (
              <p className="text-sm leading-relaxed text-rb-500" data-aave-v4-map-gap={ok.model.gap}>
                {railGapLine(ok.model.gap)}
              </p>
            )}
            <Suspense fallback={null}>
              {/* A new transaction is a new map: its pop-up closes. */}
              <RailMap key={ok.model.tx?.hash ?? "all"} family={family} model={ok.model} address={address} />
            </Suspense>
          </section>
          <section className="space-y-3 text-sm leading-relaxed text-rb-500" data-anatomy="O12.1·aave-v4">
            {(ok.eventsNote || ok.block) && (
              <p data-aave-v4-map-served={ok.block ?? ""}>
                {ok.eventsNote ??
                  `The map reads Aave V4’s events through block ${Number(ok.block).toLocaleString("en-US")}.`}
              </p>
            )}
            {reasons.length > 0 && (
              <>
                <p>The list below names what this map does not count, each with the reason.</p>
                <ul className="list-disc space-y-1 pl-5" data-aave-v4-map-not-counted="">
                  {reasons.map((x) => (
                    <li key={x.id} data-not-counted={x.id}>
                      {x.reason}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
