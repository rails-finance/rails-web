"use client";

// How one address used Compound V3 on Ethereum (ui-jobs 963): the wallet
// heading and its trail (H13; "Compound V3 map" the protocol menu's first
// row, ticked here), then the rail map (components/shared/rail-map/rail-map.tsx,
// the Compound V3 family over the markets the server listed) on the model the
// server built (lib/compound-v3/rail-map.ts), as the Aave V4 map page draws
// it. Under the map, the answer's sentence on the event view it reads and
// what the answer does not count, each with its reason. `?market=<key>`
// opens a market's map; `?tx=<hash>` draws one transaction's.

import { Suspense, useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { compoundV3Trail } from "@/components/protocol/compound/compound-v3-trail";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import { compoundRailFamily } from "@/lib/compound-v3/rail-map-family";
import type { CompoundV3MapState } from "@/lib/compound-v3/rail-map-page";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the rail map's pop-ups (RailMap), which hold their receipts";

/** The line over a fixture's map (lib/compound-v3/rail-map-fixture.ts). */
const COMPOUND_V3_FIXTURE_BANNER =
  "Fixture data: this account is made up, to show the map before Rails serves Compound V3’s history.";

/** The served line where the answer carries no sentence of its own. */
const servedLine = (block: string) =>
  `The map reads Rails's Compound V3 event view, whose newest event is at block ${block}; events after it appear once the view is refreshed.`;

export default function CompoundV3MapView({
  address,
  state,
  fixture = false,
}: {
  address: string;
  state: CompoundV3MapState;
  /** The answer is a fixture's: the page says so. */
  fixture?: boolean;
}) {
  const registry = useReceiptRegistry();
  const ok = state.kind === "ok" ? state : null;
  const groups = ok?.groups ?? null;
  // One family object per markets list: the map keys its colours by it.
  const family = useMemo(() => (groups ? compoundRailFamily(groups) : null), [groups]);
  const reasons = ok?.notCounted.filter((x) => x.reason) ?? [];
  return (
    <div className="py-8 space-y-6" data-compound-v3-map-page="">
      <DetailTopRow
        session="compound"
        wallet={address}
        owner={{ wallet: address, pending: false, chain: 1, trail: compoundV3Trail(address) }}
        // The recency alone over the map (ui-jobs 961).
        showPrices={false}
        tools={false}
      />
      {fixture && (
        <p
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          role="note"
          data-compound-v3-map-fixture=""
        >
          {COMPOUND_V3_FIXTURE_BANNER}
        </p>
      )}
      {state.kind === "unread" && (
        <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
      )}
      {ok && family && (
        <ProvReceiptsScope registry={registry}>
          <section
            data-compound-v3-map=""
            data-prov-scope="compound-v3-map"
            data-anatomy="O12·compound-v3"
            className="space-y-2"
          >
            {ok.model.gap != null && (
              <p className="text-sm leading-relaxed text-rb-500" data-compound-v3-map-gap={ok.model.gap}>
                {railGapLine(ok.model.gap)}
              </p>
            )}
            <Suspense fallback={null}>
              {/* A new transaction is a new map: its pop-up closes. */}
              <RailMap key={ok.model.tx?.hash ?? "all"} family={family} model={ok.model} address={address} />
            </Suspense>
          </section>
          <section className="space-y-3 text-sm leading-relaxed text-rb-500" data-anatomy="O12.1·compound-v3">
            {(ok.eventsNote || ok.block) && (
              <p data-compound-v3-map-served={ok.block ?? ""}>
                {ok.eventsNote ?? servedLine(Number(ok.block).toLocaleString("en-US"))}
              </p>
            )}
            {reasons.length > 0 && (
              <>
                <p>The list below names what this map does not count, each with the reason.</p>
                <ul className="list-disc space-y-1 pl-5" data-compound-v3-map-not-counted="">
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
