"use client";

// How one address used Aave V4 on Ethereum or Base (ui-jobs 963, 982): the
// wallet heading and its trail (H13; "Aave V4 map" the protocol menu's first
// row, ticked here), then the rail map (components/shared/rail-map/rail-map.tsx,
// the Aave V4 family over the spokes and reserves the server listed, on the
// chain's setting) on the model the server built (lib/aave-v4/rail-map.ts),
// as the SparkLend and Aave V3 map pages draw it. Under the map, the block
// the answer's events are read through with its sentence on the event view,
// what the answer does not count, and on Base how much of the spoke's
// history Rails holds, from the lane's coverage (`coverageLine`).
// `?reserve=<key>` opens a reserve's map; `?tx=<hash>` draws one
// transaction's.

import { Suspense, useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { aaveV4Trail } from "@/components/protocol/aave-v4/aave-v4-trail";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import { aaveV4RailFamily, aaveV4RailSetting } from "@/lib/aave-v4/rail-map-family";
import type { AaveV4RailCoverage } from "@/lib/aave-v4/rail-map";
import type { AaveV4MapState } from "@/lib/aave-v4/rail-map-page";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the rail map's pop-ups (RailMap), which hold their receipts";

/** The line over a fixture's map (lib/aave-v4/rail-map-fixture.ts), by chain. */
const AAVE_V4_FIXTURE_BANNER = {
  ethereum: "Fixture data: this account is made up, to show the map before Rails serves Aave V4’s history.",
  base: "Fixture data: this account is made up, to show the map before Rails serves Aave V4’s history on Base.",
};

/** The map's line on how much of the Mag7 spoke's history Rails holds, from
 *  the lane's coverage (base_lending_coverage): the history read's block and
 *  the gap it leaves while it walks; null where the answer could not tell. */
function coverageLine(c: AaveV4RailCoverage | null): string {
  if (c === null) return "Rails could not read how complete its record of the spoke is.";
  if (c.historyComplete) return "Rails holds the spoke’s events from its first block.";
  const at = (c.backfillNextBlock ?? c.deployBlock).toLocaleString("en-US");
  const to = c.backfillTo != null ? `, block ${c.backfillTo.toLocaleString("en-US")}` : "";
  return `Rails is still reading the spoke’s history and has reached block ${at}, so this map may miss events between that block and where the live index takes over${to}.`;
}

export default function AaveV4MapView({
  address,
  state,
  fixture = false,
  chain = "ethereum",
}: {
  address: string;
  state: AaveV4MapState;
  /** The answer is a fixture's: the page says so. */
  fixture?: boolean;
  /** The deployment the map draws. */
  chain?: "ethereum" | "base";
}) {
  const registry = useReceiptRegistry();
  const setting = aaveV4RailSetting(chain);
  const ok = state.kind === "ok" ? state : null;
  const reserves = ok?.reserves ?? null;
  const markets = ok?.markets ?? null;
  // One family object per reserves list: the map keys its colours by it.
  const family = useMemo(
    () => (reserves && markets ? aaveV4RailFamily(reserves, markets, setting) : null),
    [reserves, markets, setting],
  );
  const reasons = ok?.notCounted.filter((x) => x.reason) ?? [];
  const base = chain === "base";
  return (
    <div className="py-8 space-y-6" data-aave-v4-map-page="">
      <DetailTopRow
        session={setting.session}
        wallet={address}
        owner={{ wallet: address, pending: false, chain: setting.chainId, trail: aaveV4Trail(address, chain) }}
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
          {AAVE_V4_FIXTURE_BANNER[chain]}
        </p>
      )}
      {state.kind === "unread" && (
        <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
      )}
      {ok && family && (
        <ProvReceiptsScope registry={registry}>
          <section
            data-aave-v4-map=""
            data-prov-scope="aave-v4-map"
            data-anatomy={base ? "O12·aave-v4-base" : "O12·aave-v4"}
            className="space-y-2"
          >
            {ok.model.gap != null && (
              <p className="text-sm leading-relaxed text-ink-body" data-aave-v4-map-gap={ok.model.gap}>
                {railGapLine(ok.model.gap)}
              </p>
            )}
            <Suspense fallback={null}>
              {/* A new transaction is a new map: its pop-up closes. */}
              <RailMap key={ok.model.tx?.hash ?? "all"} family={family} model={ok.model} address={address} />
            </Suspense>
          </section>
          <section
            className="space-y-3 text-sm leading-relaxed text-rb-500"
            data-anatomy={base ? "O12.1·aave-v4-base" : "O12.1·aave-v4"}
          >
            {(ok.eventsNote || ok.block) && (
              <p data-aave-v4-map-served={ok.block ?? ""}>
                {ok.eventsNote ??
                  (base
                    ? `The map reads the Mag7 spoke’s events on Base through block ${Number(ok.block).toLocaleString("en-US")}.`
                    : `The map reads Aave V4’s events through block ${Number(ok.block).toLocaleString("en-US")}.`)}
              </p>
            )}
            {ok.coverage !== undefined && <p data-aave-v4-map-coverage="">{coverageLine(ok.coverage)}</p>}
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
